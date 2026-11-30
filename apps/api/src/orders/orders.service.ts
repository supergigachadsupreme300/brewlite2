import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { ProductsService } from '../products/products.service';
import {
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PickupType,
} from './order.entity';
import { CreateOrderDto } from './dto/create-order.dto';
import { PromosService } from '../promos/promos.service';

@Injectable()
export class OrdersService {
  private readonly orders: Order[] = [];

  constructor(
    private readonly productsService: ProductsService,
    @Optional() private readonly authService?: AuthService,
    @Optional() private readonly promosService?: PromosService,
  ) {
    if (process.env.NODE_ENV !== 'test') {
      this.seedOrders();
    }
  }

  private readonly promoCodes: Record<string, { type: 'fixed' | 'percent'; value: number; maxDiscount?: number }> = {
    BREWLITE: { type: 'fixed', value: 20000 },
    SALE20: { type: 'percent', value: 20, maxDiscount: 30000 },
    WELCOME: { type: 'fixed', value: 15000 },
  };

  // Theo dõi mã giảm giá đã sử dụng theo từng người dùng (userId hoặc SĐT) để mỗi mã chỉ dùng 1 lần
  private readonly usedPromos = new Map<string, Set<string>>();

  validatePromo(code: string): { type: 'fixed' | 'percent'; value: number; maxDiscount?: number } | null {
    if (this.promosService) {
      const promo = this.promosService.validatePromo(code.toUpperCase());
      if (!promo || this.promosService.isExpired(promo)) return null;
      return { type: promo.type, value: promo.value, maxDiscount: promo.maxDiscount };
    }
    return this.promoCodes[code.toUpperCase()] ?? null;
  }

  private seedOrders(): void {
    const customerId = 'user-customer-seed';
    const customerName = 'BrewLite Customer';
    const customerPhone = '0901234567';

    const makeItem = (productId: string, quantity: number, size: 'S' | 'M' | 'L' = 'M') => {
      const product = this.productsService.findOne(productId);
      return {
        id: `seed-item-${productId}-${Math.random().toString(36).substring(2, 7)}`,
        orderId: '',
        productId: product.id,
        productName: product.name,
        quantity,
        size,
        unitPrice: product.price,
        lineTotal: Number((product.price * quantity).toFixed(2)),
      };
    };

    const seedData: { status: OrderStatus; items: { productId: string; quantity: number; size?: 'S' | 'M' | 'L' }[]; pickupType?: PickupType; paymentMethod?: PaymentMethod }[] = [
      { status: OrderStatus.PENDING, items: [{ productId: '1', quantity: 2, size: 'M' }], pickupType: PickupType.TAKEAWAY, paymentMethod: PaymentMethod.MOMO },
      { status: OrderStatus.PAID, items: [{ productId: '2', quantity: 1, size: 'L' }], pickupType: PickupType.TAKEAWAY, paymentMethod: PaymentMethod.CARD },
      { status: OrderStatus.PREPARING, items: [{ productId: '3', quantity: 1, size: 'M' }, { productId: '6', quantity: 2, size: 'M' }], pickupType: PickupType.DINE_IN, paymentMethod: PaymentMethod.BANK_TRANSFER },
      { status: OrderStatus.READY, items: [{ productId: '4', quantity: 1, size: 'L' }], pickupType: PickupType.TAKEAWAY, paymentMethod: PaymentMethod.MOMO },
      { status: OrderStatus.COMPLETED, items: [{ productId: '1', quantity: 1, size: 'S' }], pickupType: PickupType.DINE_IN, paymentMethod: PaymentMethod.CARD },
      { status: OrderStatus.PAYMENT_FAILED, items: [{ productId: '2', quantity: 2, size: 'M' }], pickupType: PickupType.TAKEAWAY, paymentMethod: PaymentMethod.CARD },
      { status: OrderStatus.CANCELLED, items: [{ productId: '4', quantity: 1, size: 'M' }], pickupType: PickupType.TAKEAWAY, paymentMethod: PaymentMethod.MOMO },
    ];

    seedData.forEach((s, idx) => {
      const items = s.items.map((it) => makeItem(it.productId, it.quantity, it.size));
      const orderId = `SEED-ORD-${idx + 1}`;
      items.forEach((item) => (item.orderId = orderId));
      const total = items.reduce((sum, it) => sum + it.lineTotal, 0);
      const now = new Date(Date.now() - (seedData.length - idx) * 3600000).toISOString();

      const order: Order = {
        id: orderId,
        userId: customerId,
        customerName,
        customerPhone,
        pickupType: s.pickupType ?? PickupType.TAKEAWAY,
        tableNumber: s.pickupType === PickupType.DINE_IN ? 'Bàn 05' : undefined,
        paymentMethod: s.paymentMethod ?? PaymentMethod.MOMO,
        status: s.status,
        items,
        total: Number(total.toFixed(2)),
        note: `Đơn seed trạng thái ${s.status}`,
        createdAt: now,
        updatedAt: now,
      };
      this.orders.push(order);
    });

    console.log(`[Orders] Seeded ${seedData.length} orders for ${customerId}`);
  }

  createOrder(dto: CreateOrderDto): Order {
    // 1. Kiểm tra giỏ hàng không rỗng (BR-06)
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('Giỏ hàng không được để trống (BR-06)');
    }

    // 2. Validate thông tin khách hàng
    if (!dto.customerName || dto.customerName.trim().length < 2) {
      throw new BadRequestException('Tên khách hàng phải có ít nhất 2 ký tự');
    }

    const phoneRegex = /^0[0-9]{9}$/;
    if (!dto.customerPhone || !phoneRegex.test(dto.customerPhone.trim())) {
      throw new BadRequestException(
        'Số điện thoại không hợp lệ, phải gồm 10 chữ số bắt đầu bằng số 0'
      );
    }

    // 3. Validate hình thức nhận món (Mang đi / Dùng tại quán)
    if (
      dto.pickupType === PickupType.DINE_IN &&
      (!dto.tableNumber || !dto.tableNumber.trim())
    ) {
      throw new BadRequestException(
        'Vui lòng nhập số bàn khi chọn dùng tại quán'
      );
    }

    // 4. Kiểm tra tồn kho của toàn bộ sản phẩm trước khi tạo đơn (Atomicity)
    const orderItems: OrderItem[] = [];
    let total = 0;

    for (const itemDto of dto.items) {
      if (!itemDto.quantity || itemDto.quantity <= 0) {
        throw new BadRequestException('Số lượng mỗi món phải lớn hơn 0');
      }

      if (itemDto.size && !['S', 'M', 'L'].includes(itemDto.size)) {
        throw new BadRequestException('Size phải là S, M hoặc L');
      }

      const allowedToppings = new Set(['pearl', 'jelly', 'cheese', 'caramel', 'extra shot', 'extra_shot']);
      if (itemDto.toppings) {
        for (const t of itemDto.toppings) {
          if (typeof t !== 'string' || !t.trim()) {
            throw new BadRequestException('Topping không hợp lệ');
          }
          if (!allowedToppings.has(String(t).trim().toLowerCase())) {
            throw new BadRequestException(`Topping không có trong danh mục: ${t}`);
          }
        }
      }

      const product = this.productsService.findOne(itemDto.productId);
      if (!product) {
        throw new BadRequestException(
          `Sản phẩm với mã "${itemDto.productId}" không tồn tại`
        );
      }

      if (product.stock < itemDto.quantity) {
        throw new BadRequestException(
          `Món "${product.name}" không đủ số lượng trong kho (còn ${product.stock}, yêu cầu ${itemDto.quantity})`
        );
      }

      if (!product.isAvailable) {
        throw new BadRequestException(`Món "${product.name}" hiện không còn bán`);
      }

      // Tính toán giá (phụ thu size/topping) ở backend
      const sizeSurcharge = itemDto.size === 'L' ? 8000 : itemDto.size === 'M' ? 4000 : 0;
      const toppingSurcharge = (itemDto.toppings || []).reduce((sum, t) => {
        const key = t.toLowerCase();
        if (key === 'cheese' || key === 'kem cheese') return sum + 8000;
        return sum + 5000;
      }, 0);
      const unitPrice = Number((product.price + sizeSurcharge + toppingSurcharge).toFixed(2));
      const lineTotal = Number((unitPrice * itemDto.quantity).toFixed(2));
      total = Number((total + lineTotal).toFixed(2));

      orderItems.push({
        id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        orderId: '',
        productId: product.id,
        productName: product.name,
        quantity: itemDto.quantity,
        size: itemDto.size || 'M',
        toppings: itemDto.toppings && itemDto.toppings.length ? [...itemDto.toppings] : undefined,
        unitPrice,
        lineTotal,
      });
    }

    // 5a. Kiểm tra mã giảm giá hợp lệ và chưa được người dùng này sử dụng (trước khi trừ kho)
    if (dto.promoCode) {
      const code = dto.promoCode.trim().toUpperCase();
      const promo = this.validatePromo(code);
      if (!promo) {
        // Kiểm tra xem mã có tồn tại nhưng hết hạn không
        throw new BadRequestException('Mã giảm giá không hợp lệ hoặc đã hết hạn');
      }
      if (promo) {
        const userKey = dto.userId || dto.customerPhone?.trim();
        if (userKey) {
          const used = this.usedPromos.get(userKey);
          if (used && used.has(code)) {
            throw new BadRequestException('Mã giảm giá này đã được bạn sử dụng trước đó');
          }
        }
      }
    }

    // 5. (Stock decrement được thực hiện khi đơn chuyển sang PAID)

    // 6. Áp dụng mã giảm giá (promo code)
    let discount = 0;
    let appliedPromo: string | undefined;
    if (dto.promoCode) {
      const code = dto.promoCode.trim().toUpperCase();
      const promo = this.validatePromo(code);
      if (!promo) {
        // Kiểm tra xem mã có tồn tại nhưng hết hạn không
        throw new BadRequestException('Mã giảm giá không hợp lệ hoặc đã hết hạn');
      }
      if (promo) {
        if (promo.type === 'fixed') {
          discount = promo.value;
        } else if (promo.type === 'percent') {
          discount = Number(((total * promo.value) / 100).toFixed(2));
          if (promo.maxDiscount && discount > promo.maxDiscount) {
            discount = promo.maxDiscount;
          }
        }
        appliedPromo = code;
      }
    }

    // 7. Đổi điểm thưởng (redeem loyalty points)
    let pointsRedeemed = 0;
    if (dto.redeemPoints && dto.redeemPoints > 0 && dto.userId) {
      if (this.authService) {
        const balance = this.authService.getLoyaltyPoints(dto.userId);
        if (dto.redeemPoints > balance) {
          throw new BadRequestException('Điểm thưởng không đủ để đổi');
        }
      }
      // 1 point = 1000 VND
      const maxRedeem = Math.floor(total / 1000);
      const redeem = Math.min(dto.redeemPoints, maxRedeem);
      if (redeem <= 0) {
        throw new BadRequestException('Số điểm đổi không hợp lệ');
      }
      pointsRedeemed = redeem;
      discount += redeem * 1000;
      if (this.authService && dto.userId) {
        const ok = this.authService.redeemLoyaltyPoints(dto.userId, redeem);
        if (!ok) {
          throw new BadRequestException('Đổi điểm thưởng thất bại');
        }
      }
    }

    const finalTotal = Math.max(0, Number((total - discount).toFixed(2)));

    // 8. Tạo đơn hàng mới ở trạng thái khởi tạo PENDING
    const orderId = `ORD-${Date.now().toString(36).toUpperCase()}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;
    orderItems.forEach((item) => (item.orderId = orderId));

    const now = new Date().toISOString();
    const order: Order = {
      id: orderId,
      userId: dto.userId,
      customerName: dto.customerName.trim(),
      customerPhone: dto.customerPhone.trim(),
      pickupType: dto.pickupType,
      tableNumber:
        dto.pickupType === PickupType.DINE_IN
          ? dto.tableNumber?.trim()
          : undefined,
      paymentMethod: dto.paymentMethod,
      status: OrderStatus.PENDING,
      stockDeducted: false,
      items: orderItems,
      total: finalTotal,
      promoCode: appliedPromo,
      discount: discount > 0 ? discount : undefined,
      pointsRedeemed: pointsRedeemed > 0 ? pointsRedeemed : undefined,
      note: dto.note?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };

    // Ghi nhận mã giảm giá đã sử dụng cho người dùng (mỗi mã chỉ 1 lần)
    if (appliedPromo) {
      const userKey = dto.userId || dto.customerPhone?.trim();
      if (userKey) {
        if (!this.usedPromos.has(userKey)) {
          this.usedPromos.set(userKey, new Set());
        }
        this.usedPromos.get(userKey)!.add(appliedPromo);
      }
    }

    this.orders.push(order);
    return order;
  }

  findAll(userId?: string, isAdmin: boolean = true): Order[] {
    let filtered = this.orders;
    if (!isAdmin) {
      if (userId) {
        filtered = this.orders.filter((o) => o.userId === userId);
      } else {
        filtered = [];
      }
    }
    return [...filtered].sort((a, b) => {
      const diff =
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      if (diff !== 0) return diff;
      return this.orders.indexOf(b) - this.orders.indexOf(a);
    });
  }

  findOne(id: string, userId?: string, isAdmin: boolean = true): Order {
    const order = this.orders.find((o) => o.id === id);
    if (!order) {
      throw new NotFoundException(`Đơn hàng với mã "${id}" không tồn tại`);
    }
    if (!isAdmin && userId && order.userId && order.userId !== userId) {
      throw new ForbiddenException('Bạn không có quyền truy cập đơn hàng này');
    }
    return order;
  }

  updateStatus(id: string, newStatus: OrderStatus, userId?: string, isAdmin: boolean = true): Order {
    const order = this.findOne(id, userId, isAdmin);

    // Bảo vệ chuyển trạng thái: chỉ admin được sửa; user thường chỉ được hủy đơn của chính mình
    // khi đơn đang ở trạng thái chờ thanh toán / đã thanh toán / thanh toán thất bại.
    if (!isAdmin) {
      if (newStatus !== OrderStatus.CANCELLED) {
        throw new ForbiddenException('Bạn không có quyền thay đổi trạng thái đơn hàng');
      }
      if (!userId || order.userId !== userId) {
        throw new ForbiddenException('Bạn không có quyền thay đổi trạng thái đơn hàng');
      }
      if (
        order.status !== OrderStatus.PENDING &&
        order.status !== OrderStatus.PAID &&
        order.status !== OrderStatus.PAYMENT_FAILED
      ) {
        throw new ForbiddenException('Chỉ có thể hủy đơn khi đang chờ thanh toán / đã thanh toán / thanh toán thất bại');
      }
    }

    this.assertTransition(order.status, newStatus);

    // Trừ kho khi đơn chuyển sang PAID (chỉ 1 lần)
    if (newStatus === OrderStatus.PAID && !order.stockDeducted) {
      for (const item of order.items) {
        try {
          const product = this.productsService.findOne(item.productId);
          if (product) {
            product.stock -= item.quantity;
          }
        } catch {
          // bỏ qua nếu sản phẩm không tìm thấy
        }
      }
      order.stockDeducted = true;
    }

    // Nếu đơn hàng bị hủy -> hoàn lại tồn kho chỉ khi đã trừ kho trước đó
    if (newStatus === OrderStatus.CANCELLED && order.stockDeducted) {
      for (const item of order.items) {
        try {
          const product = this.productsService.findOne(item.productId);
          if (product) {
            product.stock += item.quantity;
          }
        } catch {
          // bỏ qua nếu sản phẩm không tìm thấy
        }
      }
      order.stockDeducted = false;
    }

    // Hoàn/trừ điểm thưởng khi hủy đơn
    if (newStatus === OrderStatus.CANCELLED) {
      // Hoàn điểm đã redeem
      if (order.pointsRedeemed && order.pointsRedeemed > 0 && order.userId && this.authService) {
        this.authService.addLoyaltyPoints(order.userId, order.pointsRedeemed, `Refund points for cancelled order ${order.id}`);
        order.pointsRedeemed = 0;
      }
      // Thu hồi điểm đã earn (nếu đã thanh toán)
      if (order.pointsEarned && order.pointsEarned > 0 && order.userId && this.authService) {
        this.authService.addLoyaltyPoints(order.userId, -order.pointsEarned, `Revoke points for cancelled order ${order.id}`);
        order.pointsEarned = 0;
      }

      // Cho phép dùng lại mã giảm giá cho đơn khác
      if (order.promoCode) {
        const userKey = order.userId || order.customerPhone?.trim();
        if (userKey) {
          const used = this.usedPromos.get(userKey);
          if (used) {
            used.delete(order.promoCode);
            if (used.size === 0) this.usedPromos.delete(userKey);
          }
        }
        order.promoCode = undefined;
      }
    }

    order.status = newStatus;
    order.updatedAt = new Date().toISOString();
    return order;
  }

  /**
   * Cỗ máy trạng thái đơn hàng (Order State Machine - FR-10)
   * Kiểm soát chặt chẽ các bước chuyển trạng thái hợp lệ
   */
  assertTransition(current: OrderStatus, next: OrderStatus): void {
    if (!Object.values(OrderStatus).includes(current)) {
      throw new BadRequestException(`Trạng thái hiện tại không hợp lệ: ${current}`);
    }
    if (!Object.values(OrderStatus).includes(next)) {
      throw new BadRequestException(`Trạng thái đích không hợp lệ: ${next}`);
    }
    const allowedTransitions: Record<OrderStatus, OrderStatus[]> = {
      [OrderStatus.PENDING]: [
        OrderStatus.PAID,
        OrderStatus.PAYMENT_FAILED,
        OrderStatus.CANCELLED,
      ],
      [OrderStatus.PAID]: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
      [OrderStatus.PREPARING]: [OrderStatus.READY],
      [OrderStatus.READY]: [OrderStatus.COMPLETED],
      [OrderStatus.PAYMENT_FAILED]: [OrderStatus.PAID, OrderStatus.CANCELLED],
      [OrderStatus.COMPLETED]: [], // Trạng thái kết thúc
      [OrderStatus.CANCELLED]: [], // Trạng thái kết thúc
    };

    const allowed = allowedTransitions[current] || [];
    if (!allowed.includes(next)) {
      throw new BadRequestException(
        `Không thể chuyển đổi trạng thái đơn hàng từ ${current} sang ${next}`
      );
    }
  }
}
