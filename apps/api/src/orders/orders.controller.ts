import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { OrdersService } from './orders.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { AuthGuard } from '../auth/auth.guard';

@Controller('orders')
@UseGuards(AuthGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  create(@Body() createOrderDto: CreateOrderDto, @Req() req?: { user?: { id: string; role?: string } }) {
    // Không tin userId từ client; chỉ lấy từ token
    createOrderDto.userId = req?.user?.id;
    return this.ordersService.createOrder(createOrderDto);
  }

  @Get()
  findAll(@Req() req?: { user?: { id: string; role?: string } }) {
    if (req?.user?.role !== 'ADMIN') {
      throw new (require('@nestjs/common').ForbiddenException)('Chỉ admin mới được xem tất cả đơn hàng');
    }
    return this.ordersService.findAll(req?.user?.id, true);
  }

  @Get('mine')
  findMine(@Req() req?: { user?: { id: string } }) {
    if (!req?.user?.id) {
      throw new (require('@nestjs/common').UnauthorizedException)('Thiếu token xác thực');
    }
    return this.ordersService.findAll(req.user.id, false);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req?: { user?: { id: string; role?: string } }) {
    return this.ordersService.findOne(id, req?.user?.id, req?.user?.role === 'ADMIN');
  }

  @Patch(':id/status')
  updateStatus(
    @Param('id') id: string,
    @Body() updateOrderStatusDto: UpdateOrderStatusDto,
    @Req() req?: { user?: { id: string; role?: string } },
  ) {
    return this.ordersService.updateStatus(
      id,
      updateOrderStatusDto.status,
      req?.user?.id,
      req?.user?.role === 'ADMIN',
    );
  }
}