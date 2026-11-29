import { Body, Controller, Delete, Get, Param, Post, Put, Req, UseGuards, UsePipes, ValidationPipe } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { PromosService } from './promos.service';
import { CreatePromoDto, UpdatePromoDto } from './dto/promo.dto';

@Controller('promos')
@UseGuards(AuthGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class PromosController {
  constructor(private readonly promosService: PromosService) {}

  private isAdmin(req: any): boolean {
    return req?.user?.role === 'ADMIN';
  }

  @Get()
  getAll(@Req() req: any) {
    const all = this.promosService.getAll();
    if (!this.isAdmin(req)) {
      return all.filter((p) => !this.promosService.isExpired(p));
    }
    return all;
  }

  @Post()
  create(@Body() dto: CreatePromoDto, @Req() req: any) {
    if (!this.isAdmin(req)) {
      throw new (require('@nestjs/common').ForbiddenException)('Chỉ admin mới được thêm mã giảm giá');
    }
    return this.promosService.create(dto);
  }

  @Put(':code')
  update(@Param('code') code: string, @Body() dto: UpdatePromoDto, @Req() req: any) {
    if (!this.isAdmin(req)) {
      throw new (require('@nestjs/common').ForbiddenException)('Chỉ admin mới được sửa mã giảm giá');
    }
    return this.promosService.update(code, dto);
  }

  @Delete(':code')
  remove(@Param('code') code: string, @Req() req: any) {
    if (!this.isAdmin(req)) {
      throw new (require('@nestjs/common').ForbiddenException)('Chỉ admin mới được xóa mã giảm giá');
    }
    this.promosService.delete(code);
    return { success: true };
  }
}