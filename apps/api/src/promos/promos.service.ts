import { BadRequestException, Injectable } from '@nestjs/common';
import { PromoCode } from './promo.entity';
import { CreatePromoDto, UpdatePromoDto } from './dto/promo.dto';

@Injectable()
export class PromosService {
  private readonly promos = new Map<string, PromoCode>();

  constructor() {
    const now = new Date().toISOString();
    const defaultExpiry = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    this.promos.set('BREWLITE', { code: 'BREWLITE', type: 'fixed', value: 20000, createdAt: now, expiresAt: defaultExpiry });
    this.promos.set('SALE20', { code: 'SALE20', type: 'percent', value: 20, maxDiscount: 30000, createdAt: now, expiresAt: defaultExpiry });
    this.promos.set('WELCOME', { code: 'WELCOME', type: 'fixed', value: 15000, createdAt: now, expiresAt: defaultExpiry });
  }

  isExpired(promo: PromoCode): boolean {
    if (!promo.expiresAt) return false;
    return new Date(promo.expiresAt).getTime() < Date.now();
  }

  validatePromo(code: string): PromoCode | null {
    const promo = this.promos.get(code.toUpperCase());
    if (!promo) return null;
    if (this.isExpired(promo)) return null;
    return promo;
  }

  // expose raw (for orders) - returns promo if not expired
  getPromo(code: string): PromoCode | null {
    return this.validatePromo(code);
  }

  getAll(): PromoCode[] {
    return [...this.promos.values()];
  }

  create(dto: CreatePromoDto): PromoCode {
    const code = dto.code.trim().toUpperCase();
    if (this.promos.has(code)) {
      throw new BadRequestException('Mã giảm giá đã tồn tại');
    }
    if (dto.type === 'percent' && (dto.value < 0 || dto.value > 100)) {
      throw new BadRequestException('Phần trăm giảm giá phải từ 0 đến 100');
    }
    const now = new Date().toISOString();
    const createdAt = now;
    if (dto.expiresAt) {
      const exp = new Date(dto.expiresAt);
      if (isNaN(exp.getTime())) throw new BadRequestException('Ngày hết hạn không hợp lệ');
      if (exp.getTime() < new Date(createdAt).getTime()) {
        throw new BadRequestException('Hạn sử dụng không được trước ngày tạo');
      }
    }
    const promo: PromoCode = {
      code,
      type: dto.type,
      value: dto.value,
      maxDiscount: dto.maxDiscount,
      createdAt,
      expiresAt: dto.expiresAt,
    };
    this.promos.set(code, promo);
    return promo;
  }

  update(code: string, dto: UpdatePromoDto): PromoCode {
    const existing = this.promos.get(code.toUpperCase());
    if (!existing) throw new BadRequestException('Mã giảm giá không tồn tại');
    const updated: PromoCode = { ...existing };
    if (dto.type !== undefined) updated.type = dto.type;
    if (dto.value !== undefined) {
      const t = updated.type;
      if (t === 'percent' && (dto.value < 0 || dto.value > 100)) {
        throw new BadRequestException('Phần trăm giảm giá phải từ 0 đến 100');
      }
      updated.value = dto.value;
    }
    if (dto.maxDiscount !== undefined) updated.maxDiscount = dto.maxDiscount;
    if (dto.expiresAt !== undefined) {
      if (dto.expiresAt === '') {
        updated.expiresAt = undefined;
      } else {
        const exp = new Date(dto.expiresAt);
        if (isNaN(exp.getTime())) throw new BadRequestException('Ngày hết hạn không hợp lệ');
        if (exp.getTime() < new Date(existing.createdAt).getTime()) {
          throw new BadRequestException('Hạn sử dụng không được trước ngày tạo');
        }
        updated.expiresAt = dto.expiresAt;
      }
    }
    this.promos.set(code.toUpperCase(), updated);
    return updated;
  }

  delete(code: string): void {
    if (!this.promos.has(code.toUpperCase())) {
      throw new BadRequestException('Mã giảm giá không tồn tại');
    }
    this.promos.delete(code.toUpperCase());
  }
}