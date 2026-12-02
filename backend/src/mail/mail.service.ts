import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

@Injectable()
export class MailService {
    private readonly resend : Resend;
    private readonly logger = new Logger(MailService.name);

    constructor (private readonly config: ConfigService){
        this.resend = new Resend(
            this.config.getOrThrow<string>('RESEND_API_KEY'),
        );
    }

    async sendPasswordResetEmail(
        email:string,
        resetToken :string
    ):Promise<void>{
        const frontendUrl = this.config
        .getOrThrow<string>('FRONTEND_URL')
        .replace(/\/$/, '');

        const resetLink = 
        `${frontendUrl}/reset-password?token=`+encodeURIComponent(resetToken);

        const { error } = await this.resend.emails.send({
            from: this.config.getOrThrow<string>(
                'RESEND_FROM_EMAIL',
            ),
            to : email,
            subject: 'TecoStore - Đặt lại mật khẩu',
            text: [
                'Bạn đã yêu cầu đặt lại mật khẩu TecoStore.',
                '',
                `Truy cập đường dẫn: ${resetLink}`,
                '',
                'Đường dẫn có hiệu lực trong 15 phút.',
                'Nếu bạn không yêu cầu, hãy bỏ qua email này.',
            ].join('\n')
        })

        if ( error ){
            this.logger.error(
                `Resend không thể gửi email: ${error.message}`,
            );
            throw new Error ('Không thể gửi email đặt lại mật khẩu')
        }
    }
}
