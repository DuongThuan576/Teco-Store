import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  constructor(
    private readonly configService: ConfigService,
  ) {}

  async sendPasswordResetEmail(
    email: string,
    resetToken: string,
  ): Promise<void> {
    const host = this.configService.getOrThrow<string>(
      'SMTP_HOST',
    );

    const port = Number(
      this.configService.getOrThrow<string>('SMTP_PORT'),
    );

    const username = this.configService.getOrThrow<string>(
      'SMTP_USER',
    );

    const password = this.configService.getOrThrow<string>(
      'SMTP_PASS',
    );

    const frontendUrl = this.configService
      .getOrThrow<string>('FRONTEND_URL')
      .replace(/\/$/, '');

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: {
        user: username,
        pass: password,
      },
    });

    const resetLink =
      `${frontendUrl}/reset-password?token=` +
      encodeURIComponent(resetToken);

    await transporter.sendMail({
      from: username,
      to: email,
      subject: 'TecoStore - Đặt lại mật khẩu',
      text: [
        'Bạn đã yêu cầu đặt lại mật khẩu TecoStore.',
        '',
        `Truy cập đường dẫn: ${resetLink}`,
        '',
        'Đường dẫn có hiệu lực trong 5 phút.',
        'Nếu bạn không yêu cầu, hãy bỏ qua email này.',
      ].join('\n'),
    });
  }
}
