import { BadRequestException, Injectable } from '@nestjs/common';
import { ProductsService } from '../products/products.service';
import { CartItem } from './cart.entity';

@Injectable()
export class CartsService {
  private readonly carts = new Map<string, CartItem[]>();

  constructor(private readonly productsService: ProductsService) {}

  getCart(userId: string): CartItem[] {
    return [...(this.carts.get(userId) ?? [])];
  }

  setCart(userId: string, items: CartItem[]): CartItem[] {
    const normalized = items.map((it) => {
      // Validate product existence and stock
      let product: any;
      try {
        product = this.productsService.findOne(it.productId);
      } catch {
        throw new BadRequestException(`Sản phẩm "${it.productId}" không tồn tại`);
      }
      if (!product) {
        throw new BadRequestException(`Sản phẩm "${it.productId}" không tồn tại`);
      }
      if (!product.isAvailable) {
        throw new BadRequestException(`Món "${product.name}" hiện không còn bán`);
      }
      if (product.stock < it.quantity) {
        throw new BadRequestException(
          `Món "${product.name}" không đủ số lượng trong kho (còn ${product.stock}, yêu cầu ${it.quantity})`,
        );
      }
      const allowedToppings = new Set(['pearl', 'jelly', 'cheese', 'caramel', 'extra shot', 'extra_shot']);
      if (it.toppings) {
        for (const t of it.toppings) {
          if (typeof t !== 'string' || !String(t).trim()) {
            throw new BadRequestException('Topping không hợp lệ');
          }
          if (!allowedToppings.has(String(t).trim().toLowerCase())) {
            throw new BadRequestException(`Topping không có trong danh mục: ${t}`);
          }
        }
      }
      return {
        productId: it.productId,
        quantity: it.quantity,
        size: it.size,
        toppings: it.toppings && it.toppings.length ? [...it.toppings] : undefined,
      };
    });
    this.carts.set(userId, normalized);
    return normalized;
  }

  clearCart(userId: string): void {
    this.carts.delete(userId);
  }
}