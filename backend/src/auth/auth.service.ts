import { Injectable, ConflictException, ForbiddenException, UnauthorizedException, BadRequestException, NotFoundException } from '@nestjs/common';

import { InjectModel } from '@nestjs/mongoose';
import { Model,Types } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';

import { User } from './schemas/user.schema';
import { RegisterDTO } from './register.dto';
import { LoginDTO } from './login.dto';
import { UserRole } from './user-role.enum';
import { JwtService } from '@nestjs/jwt';
import { AuthSession } from './schemas/auth-session.schema';
import { PasswordReset } from './schemas/password-reset.schema';
import { ForgotPasswordDto } from './forgot-password.dto';
import { MailService } from '../mail/mail.service';

import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

import { ResetPasswordDto } from './reset-password.dto';

@Injectable()
export class AuthService {
    constructor(
        @InjectModel(User.name)
        private readonly userModel:Model<User>,

        private readonly jwtService:JwtService,

        @InjectModel(AuthSession.name)
        private readonly authSessionModel:Model<AuthSession>,

        @InjectModel(PasswordReset.name)
        private readonly passwordResetModel: Model<PasswordReset>,
        
        private readonly mailService: MailService,

        @InjectConnection()
        private readonly connection: Connection,
    ){}

    //Đăng ký
    async register( registerDTO : RegisterDTO){
        //Chuẩn hóa email mới
        const email = registerDTO.email.trim().toLocaleLowerCase()

        //Kiểm tra email tồn tại chưa
        const existingUser = await this.userModel.findOne({email}).exec();

        if (existingUser){
            throw new ConflictException(
                'Email đã được đăng ký',
            );
        }

        //Kiểm tra giới hạn 72Byte của bcrypt
        if(Buffer.byteLength(registerDTO.password,'utf-8') >72 ){
            throw new BadRequestException(
                'Mật khẩu không được quá 72 Byte UTF-8'
            );
        }

        //hash mật khẩu 
        const hashedPassword = await bcrypt.hash(registerDTO.password, 12);

        //Tạo user
        try {
            const user = await this.userModel.create({
                fullName: registerDTO.fullName.trim(),
                email,
                password: hashedPassword,
                phone: registerDTO.phone ?? '',
                role: UserRole.CUSTOMER,
                status:'active' 
            });
            
            //trả về kết quả
            return {
                message: 'Đăng ký thành công',
                user: {
                    id:String(user._id),
                    fullname: user.fullName,
                    email: user.email,
                    role: user.role,
                },
            };
        }catch (error){
            if( typeof error === 'object' && error !== null && 'code' in error && error.code === 11000){
                throw new ConflictException(
                    'Email đã được đăng ký'
                )
            }
            throw error;
        }
    }

    //Đăng nhập
    async login(dto:LoginDTO){
        //chuẩn hóa email
        const email = dto.email.trim().toLowerCase();

        //Tìm user, lấy thêm password hash
        const user = await this.userModel.findOne({email}).select('+password').exec();

        //Kiểm tra user tồn tại
        if (!user){
            throw new NotFoundException(
                'Tài khoản hoặc mật khẩu không chính xác'
            );
        }

        //Kiểm tra mật khẩu
        const isMatch = await bcrypt.compare(dto.password, user.password);

        if(!isMatch){
            throw new NotFoundException(
                'Tài khoản hoặc mật khẩu không chính xác'
            );
        }

        //Kiểm tra trạng thái tài khoản
        if (user.status !== 'active'){
            throw new ForbiddenException(
                'Tài khoản đang bị vô hiệu hóa'
            );
        }

        const payload = {
            sub: String(user._id),
            role: user.role ,
            ver: user.tokenVersion ?? 0 ,
        };

        const refreshToken = await this.createRefreshSession(
            String(user._id),
        );

        const sessionId = refreshToken.split('.')[0];

        const accessToken = await this.jwtService.signAsync({
            ...payload,
            sid: sessionId,
        });
        //Đăng nhập hợp lệ 
        return {
            message: 'Xác thực thông tin đăng nhập thành công',
            accessToken,
            refreshToken,
            tokenType:'Bearer',
            expiresIn:900,
            user: {
                id: String(user._id),
                fullName: user.fullName,
                email: user.email,
                role: user.role,
            },
        };

    }

    private hashRefreshToken(token:string):string{
        return createHash('sha256').update(token).digest('hex');
    }

    async createRefreshSession(
        userId: string,
    ): Promise<string>{
        //sinh bí mật ngẫu nhiên
        const secret = randomBytes(32).toString('hex');

        //Hash bí mật trước khi lưu
        const tokenHash = this.hashRefreshToken(secret);

        //Thời hạn 7 ngày 
        const expiresAt = new Date(
            Date.now() + 7 * 24 * 60 * 60 * 1000,
        );

        //Tạo phiên đăng nhập
        const session = await this.authSessionModel.create({
            userId: new Types.ObjectId(userId),
            tokenHash,
            expiresAt,
            revokedAt: null,
        });

        return `${String(session._id)}.${secret}`
    }

    //refresh Token
    async refresh (refreshToken:string){
        //Kiểm tra định dạng token
        if (
            !/^[a-f0-9]{24}\.[a-f0-9]{64}$/i.test(
            refreshToken ?? '',
            )
        ) {
            throw new UnauthorizedException(
            'Refresh Token không hợp lệ',
            );
        }

        //Tách Session Id và secret
        const [sessionId, secret] = refreshToken.split('.');

        //HAsh secret để so sánh
        const oldHash = this.hashRefreshToken(secret);

        //Tìm phiên còn hiệu lực
        const session = await this.authSessionModel.findOne({
            _id: sessionId,
            tokenHash: oldHash,
            revokedAt: null,
            expiresAt: { $gt: new Date() },
        });

        if (!session) {
            throw new UnauthorizedException(
            'Phiên đăng nhập không hợp lệ hoặc đã hết hạn',
            );
        }

        //Kiểm tra user hiện tại
        const user = await this.userModel.findById(
            session.userId,
        );

        if (!user || user.status !== 'active') {
            throw new UnauthorizedException(
            'Tài khoản không còn hoạt động',
            );
        }

        //tạo refresh token mới
        const newSecret = randomBytes(32).toString('hex');
        const newHash = this.hashRefreshToken(newSecret);

        const newExpiresAt = new Date(
            Date.now() + 7 * 24 * 60 * 60 * 1000,
        );

        //Rotation bằng thao tác cập nhật nguyên tử
        const updatedSession =
            await this.authSessionModel.findOneAndUpdate(
            {
                _id: sessionId,
                tokenHash: oldHash,
                revokedAt: null,
                expiresAt: { $gt: new Date() },
            },
            {
                $set: {
                tokenHash: newHash,
                expiresAt: newExpiresAt,
                },
            },
            { returnDocument: 'after' },
            );

        if (!updatedSession) {
            throw new UnauthorizedException(
            'Refresh Token đã được sử dụng hoặc không còn hợp lệ',
            );
        }

        //Tạo JWT Access Token mới
        const accessToken = await this.jwtService.signAsync({
            sub: String(user._id),
            role: user.role,
            ver: user.tokenVersion ?? 0,
            sid: sessionId
        });
    
        //Trả cặp token mới
        return {
            accessToken,
            refreshToken: `${sessionId}.${newSecret}`,
            tokenType: 'Bearer',
            expiresIn: 900,
        };
    }

    //Đăng xuất
    async logout(refreshToken?: string): Promise<void> {
        // 1. Nếu không có Refresh Token thì kết thúc
        if (!refreshToken) {
            return;
        }

        // 2. Kiểm tra định dạng token
        const isValidFormat =
            /^[a-f0-9]{24}\.[a-f0-9]{64}$/i.test(refreshToken);

        if (!isValidFormat) {
            return;
        }

        // 3. Tách Session ID và secret
        const [sessionId, secret] = refreshToken.split('.');

        // 4. Hash secret
        const tokenHash = this.hashRefreshToken(secret);

        // 5. Thu hồi phiên tương ứng
        await this.authSessionModel.updateOne(
            {
            _id: sessionId,
            tokenHash,
            revokedAt: null,
            },
            {
            $set: {
                revokedAt: new Date(),
            },
            },
        );
    }

    // Lấy các phiên đăng nhập
    async getSessions(
        page = 1,
        limit = 10,
        userId?: string,
    ) {
        // 1. Kiểm tra userId nếu Admin có truyền
        if (userId && !Types.ObjectId.isValid(userId)) {
            throw new BadRequestException(
                'User ID không hợp lệ',
            );
        }

        // 2. Xây dựng điều kiện truy vấn
        const filter = userId
            ? { userId: new Types.ObjectId(userId) }
            : {};

        const skip = (page - 1) * limit;

        // 3. Truy vấn danh sách và tổng số phiên
        const [sessions, total] = await Promise.all([
            this.authSessionModel
            .find(filter)
            .select(
                '_id userId createdAt updatedAt expiresAt revokedAt',
            )
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit)
            .lean()
            .exec(),

            this.authSessionModel
            .countDocuments(filter)
            .exec(),
        ]);

        // 4. Xác định trạng thái
        const now = new Date();

        const data = sessions.map((session) => {
            let status = 'active';

            if (session.revokedAt) {
                status = 'revoked';
            } else if (session.expiresAt <= now) {
                status = 'expired';
            }

            return {
                id: String(session._id),
                userId: String(session.userId),
                status,
                createdAt: session.createdAt,
                updatedAt: session.updatedAt,
                expiresAt: session.expiresAt,
                revokedAt: session.revokedAt,
            };
        });

        return {
                data,
                pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        };
    }


    async revokeSession(
        sessionId: string,
        adminId: string,
    ) {
        if (!Types.ObjectId.isValid(sessionId)) {
            throw new BadRequestException(
            'Session ID không hợp lệ',
            );
        }

        const session = await this.authSessionModel
            .findById(sessionId)
            .select('userId revokedAt expiresAt')
            .exec();

        if (!session) {
            throw new NotFoundException(
            'Không tìm thấy Session',
            );
        }

        // Không cho Admin tự thu hồi phiên của chính mình
        // trong API quản trị này
        if (String(session.userId) === adminId) {
            throw new ForbiddenException(
            'Không thể tự thu hồi Session của mình',
            );
        }

        const updated = await this.authSessionModel
            .findOneAndUpdate(
            {
                _id: session._id,
                userId: session.userId,
                revokedAt: null,
                expiresAt: { $gt: new Date() },
            },
            {
                $set: {
                revokedAt: new Date(),
                },
            },
            {
                returnDocument: 'after',
            },
            )
            .select('_id userId revokedAt')
            .lean()
            .exec();

        if (!updated) {
            throw new ConflictException(
            'Session đã bị thu hồi hoặc hết hạn',
            );
        }

        return {
            message: 'Thu hồi Session thành công',
            sessionId: String(updated._id),
            userId: String(updated.userId),
            revokedAt: updated.revokedAt,
        };
    }

    //Tạo token reset pass
    private async createPasswordResetToken(
        userId: Types.ObjectId,
    ): Promise<string> {
        // 1. Sinh token ngẫu nhiên 32 byte
        const resetToken = randomBytes(32).toString('hex');

        // 2. Hash token bằng SHA-256
        const tokenHash = createHash('sha256')
            .update(resetToken)
            .digest('hex');

        // 3. Token hết hạn sau 15 phút
        const expiresAt = new Date(
            Date.now() + 15 * 60 * 1000,
        );

        // 4. Vô hiệu hóa những yêu cầu reset cũ
        await this.passwordResetModel.deleteMany({
            userId,
        });

        // 5. Chỉ lưu bản hash vào MongoDB
        await this.passwordResetModel.create({
            userId,
            tokenHash,
            expiresAt,
            usedAt: null,
        });

        // Chỉ trả token gốc cho logic gửi email nội bộ
        return resetToken;
    }


    async forgotPassword(dto: ForgotPasswordDto) {
        const message =
            'Nếu email đã được đăng ký và tài khoản đang hoạt động, bạn sẽ nhận được hướng dẫn đặt lại mật khẩu.';

        const email = dto.email.trim().toLowerCase();

        const user = await this.userModel.findOne({
            email,
            status: 'active',
    });

        // Không tiết lộ email có tồn tại hay không
        if (!user) {
            return { message };
        }

        // Hàm private đã viết ở bài 17.2
        const resetToken =
            await this.createPasswordResetToken(user._id);

        try {
            await this.mailService.sendPasswordResetEmail(
            user.email,
            resetToken,
            );
        } catch (error) {
            // Không đưa token hay nội dung email vào log
            console.error('Không thể gửi email đặt lại mật khẩu');

            // Không tiết lộ sự tồn tại của tài khoản
            return { message };
        }

        return { message };
    }

    //hàm reset pass
    async resetPassword(dto: ResetPasswordDto) {
        // 1. Kiểm tra định dạng Reset Token
        if (!/^[a-f0-9]{64}$/i.test(dto.token)) {
            throw new BadRequestException(
            'Reset Token không hợp lệ',
            );
        }

        // 2. Kiểm tra mật khẩu mới
        if (
            Buffer.byteLength(dto.newPassword, 'utf8') > 72
        ) {
            throw new BadRequestException(
            'Mật khẩu không được vượt quá 72 byte UTF-8',
            );
        }

        // 3. Hash Reset Token trước khi tìm trong DB
        const tokenHash = createHash('sha256')
            .update(dto.token)
            .digest('hex');

        // 4. Tạo bcrypt hash trước Transaction
        const hashedPassword = await bcrypt.hash(
            dto.newPassword,
            12,
        );

        // 5. Transaction đảm bảo các thay đổi nhất quán
        await this.connection.transaction(async (session) => {
            const now = new Date();

            // Kiểm tra và đánh dấu token đã sử dụng
            const resetRequest = await this.passwordResetModel
                .findOneAndUpdate(
                    {
                    tokenHash,
                    usedAt: null,
                    expiresAt: { $gt: now },
                    },
                    {
                    $set: { usedAt: now },
                    },
                    {
                    session,
                    returnDocument: 'after',
                    },
                )
                .exec();

            if (!resetRequest) {
                throw new BadRequestException(
                    'Reset Token đã hết hạn hoặc đã được sử dụng',
                );
            }

            // Đổi mật khẩu và vô hiệu hóa Access Token cũ
            const updatedUser = await this.userModel
                .findOneAndUpdate(
                    {
                    _id: resetRequest.userId,
                    status: 'active',
                    },
                    {
                    $set: { password: hashedPassword },
                    $inc: { tokenVersion: 1 },
                    },
                    {
                    session,
                    returnDocument: 'after',
                    runValidators: true,
                    },
                )
                .exec();

            if (!updatedUser) {
                throw new BadRequestException(
                    'Yêu cầu đặt lại mật khẩu không hợp lệ',
                );
            }

            // Thu hồi toàn bộ Refresh Sessions
            await this.authSessionModel.updateMany(
                {
                    userId: resetRequest.userId,
                    revokedAt: null,
                },
                {
                    $set: { revokedAt: now },
                },
                { session },
            );

            // Xóa tất cả Reset Token còn lại của tài khoản
            await this.passwordResetModel.deleteMany(
                { userId: resetRequest.userId },
                { session },
            );
        });

        return {
            message:
                'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.',
        };
    }


}
