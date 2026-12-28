import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Request, Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthUser } from '../auth/types/auth-user.type';
import { UpdateOrganisationDto, UpdatePaymentSettingsDto } from './dto/update-organisation.dto';
import { MAX_LOGO_SIZE_BYTES, OrganisationsService } from './organisations.service';

@ApiTags('Organisations')
@ApiBearerAuth()
@Controller('organisations')
export class OrganisationsController {
  constructor(private readonly organisationsService: OrganisationsService) {}

  @Get('current')
  @ApiOperation({ summary: 'Get the authenticated user organisation profile and settings' })
  getCurrent(@CurrentUser() user: AuthUser) {
    return this.organisationsService.getCurrentOrganisation(user);
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Get organisation summary metrics for the dashboard' })
  getDashboard(@CurrentUser() user: AuthUser) {
    return this.organisationsService.getDashboardSummary(user);
  }

  @Patch('current')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN)
  @ApiOperation({ summary: 'Update the current organisation profile and settings' })
  updateCurrent(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateOrganisationDto,
    @Req() req: Request,
  ) {
    return this.organisationsService.updateCurrentOrganisation(user, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('current/logo')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload organisation logo (PNG, JPEG, or WEBP up to 2 MB)' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_LOGO_SIZE_BYTES } }))
  uploadLogo(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: Request,
  ) {
    return this.organisationsService.uploadLogo(user, file, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Put('current/payment-settings')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN)
  @ApiOperation({
    summary: 'Configure per-organisation payment provider and encrypted Paystack key',
  })
  updatePaymentSettings(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdatePaymentSettingsDto,
    @Req() req: Request,
  ) {
    return this.organisationsService.updatePaymentSettings(user, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Delete('current/payment-settings/paystack-key')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN)
  @ApiOperation({ summary: 'Disconnect this organisation Paystack secret key' })
  disconnectPaystack(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.organisationsService.disconnectPaystack(user, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Public()
  @Get('logo/:filename')
  @ApiOperation({ summary: 'Serve uploaded organisation logo' })
  async getLogo(@Param('filename') filename: string, @Res() res: Response) {
    const filePath = await this.organisationsService.resolveLogoFile(filename);
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(filePath);
  }
}
