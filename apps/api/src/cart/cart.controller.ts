import { Body, Controller, Delete, Get, Put, Req, UseGuards, UsePipes, ValidationPipe } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { CartsService } from './cart.service';
import { UpdateCartDto } from './dto/cart-item.dto';

@Controller('cart')
@UseGuards(AuthGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class CartsController {
  constructor(private readonly cartsService: CartsService) {}

  @Get()
  getCart(@Req() req?: { user?: { id: string } }) {
    const userId = req?.user?.id;
    if (!userId) return { items: [] };
    return { userId, items: this.cartsService.getCart(userId) };
  }

  @Put()
  setCart(@Body() dto: UpdateCartDto, @Req() req?: { user?: { id: string } }) {
    const userId = req?.user?.id;
    if (!userId) return { items: dto.items };
    const items = this.cartsService.setCart(userId, dto.items as any);
    return { userId, items };
  }

  @Delete()
  clearCart(@Req() req?: { user?: { id: string } }) {
    const userId = req?.user?.id;
    if (userId) this.cartsService.clearCart(userId);
    return { success: true };
  }
}