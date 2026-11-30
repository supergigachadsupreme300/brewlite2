# Tổng hợp thay đổi (từ commit 41d12e0 đến hiện tại)

## Cập nhật mới nhất (29-30/11/2026)
- **75eb1e8** feat: chỉ trừ tồn kho khi đơn chuyển sang PAID, hoàn kho khi hủy đơn đã thanh toán.
- **45e4f74** feat: tính toán giá đơn hàng ở backend (size/topping surcharge).
- **ceccc10** feat: validate topping (chuỗi không rỗng) ở backend order và cart.
- **885f6d0** feat: validate topping nằm trong danh mục (pearl, jelly, cheese, caramel, extra shot).
- **146cffd** feat: hoàn/trừ loyalty points khi hủy đơn, không cho số dư âm.
- **2ba2341** feat: hoàn mã giảm giá khi hủy đơn để có thể dùng lại.
- **d50becd** feat: yêu cầu đăng nhập trước khi thêm sản phẩm vào giỏ hàng.
- **7873806** fix: sửa lỗi syntax checkout page và thêm popup khi không thể thêm sản phẩm.
- **0ffb4e1** fix: enrich cart items với product info khi load từ server để tránh lỗi hiển thị.
- **93671c9** feat: đảm bảo chỉ admin mới sửa thông tin product (thêm PUT alias).
- **48038c8** docs: cập nhật diagram (stock trừ khi PAID, không trừ khi tạo đơn).
- **e96e4c0** docs: cập nhật diagram payment (phương thức, stock decrement, loyalty points).

## 1. Backend - Xác thực & Loyalty
- **apps/api/src/auth/auth.service.ts**
  - `seedAdmin()`: id admin cố định theo env `ADMIN_ID` (mặc định `admin-user-id`), đọc `ADMIN_EMAIL/PASSWORD/NAME`.
  - `redeemLoyaltyPoints()`: validate số nguyên dương (`points <= 0` hoặc không phải integer → false).
  - `addLoyaltyPoints()`: bỏ qua nếu `points` không phải integer.
- **apps/api/src/auth/auth.controller.ts**
  - Endpoint `/auth/loyalty/redeem` dùng `RedeemPointsDto` (thay vì `{ points: number }`), ép `@IsInt()` + `@Min(1)`.
- **apps/api/src/auth/dto/redeem-points.dto.ts** (mới)
  - DTO validate điểm thưởng là số nguyên dương.

## 2. Backend - Sản phẩm
- **apps/api/src/products/products.service.ts**
  - `create()`: `isAvailable` = stock > 0 && isAvailable.
  - `update()`: khi stock <= 0 tự đặt `isAvailable = false` (nếu không truyền isAvailable).
  - `checkStock()`: trả available=false nếu quantity <= 0.
- **apps/api/src/products/dto/update-product.dto.ts**
  - `name?` thêm `@IsNotEmpty()`.

## 3. Backend - Giỏ hàng (Cart)
- **apps/api/src/cart/cart.entity.ts** (mới): interface `CartItem`, `Cart`.
- **apps/api/src/cart/cart.service.ts** (mới): `getCart`, `setCart` (validate product tồn tại/sẵn bán/đủ stock), `clearCart`.
- **apps/api/src/cart/cart.controller.ts** (mới): `GET/PUT/DELETE /cart` behind `AuthGuard`.
- **apps/api/src/cart/cart.module.ts** (mới): import AuthModule, ProductsModule.
- **apps/api/src/cart/dto/cart-item.dto.ts** (mới): `CartItemDto` (@IsNotEmpty productId, @IsInt quantity), `UpdateCartDto`.

## 4. Backend - Đơn hàng (Order)
- **apps/api/src/orders/dto/create-order.dto.ts**
  - `quantity` thêm `@IsInt()`.
  - `redeemPoints` thêm `@IsInt()`.
- **apps/api/src/orders/orders.controller.ts**
  - `create()`: override `dto.userId` từ token (chặn spoofing).
  - `findAll()`: chỉ admin xem tất cả; thêm `GET /orders/mine` cho user.
  - `findOne()`: truyền `isAdmin` xuống service.
  - `updateStatus()`: truyền `isAdmin`.
  - Thay `require()` bằng import `ForbiddenException`/`UnauthorizedException`.
- **apps/api/src/orders/orders.module.ts**: import `PromosModule`.
- **apps/api/src/orders/orders.service.ts**
  - `validatePromo()` delegate sang `PromosService` (kiểm tra hết hạn).
  - `createOrder()`:
    - Kiểm tra size hợp lệ trước khi trừ kho.
    - Từ chối sản phẩm không còn bán.
    - Kiểm tra số dư loyalty trước khi áp discount; redeem thất bại → throw.
    - Kiểm tra mã promo đã dùng → throw; ghi nhận sau khi tạo đơn.
    - Kiểm tra mã promo hết hạn/invalid → throw.
  - `findAll(userId, isAdmin)`: non-admin chỉ thấy đơn của mình.
  - `findOne(id, userId, isAdmin)`: ownership check tôn trọng isAdmin.
  - `updateStatus(...)`: admin được mọi chuyển; user thường chỉ hủy đơn PENDING/PAID/PAYMENT_FAILED của mình.
  - `assertTransition()`: validate current/next thuộc enum; siết state machine (PREPARING không cancel; chỉ tuần tự).

## 5. Backend - Thanh toán (Payment)
- **apps/api/src/payments/payments.service.ts**
  - Idempotency key scope theo `userId:orderId:key`.
  - Từ chối đơn tổng tiền <= 0.

## 6. Backend - Promo
- **apps/api/src/promos/promo.entity.ts** (mới): interface `PromoCode`.
- **apps/api/src/promos/promos.service.ts** (mới): seed mặc định; `validatePromo`, `isExpired`, `create`/`update`/`delete`, kiểm tra `expiresAt >= createdAt`, percent 0-100.
- **apps/api/src/promos/promos.controller.ts** (mới): `GET/POST/PUT/DELETE /promos`, admin-only cho write; GET filter expired cho customer. Thay `require()` bằng import.
- **apps/api/src/promos/promos.module.ts** (mới).
- **apps/api/src/promos/dto/promo.dto.ts** (mới): `CreatePromoDto`, `UpdatePromoDto`.

## 7. Backend - Schema & Main
- **apps/api/prisma/schema.prisma**: thêm model `Cart`, `CartItem`, `PromoCode`; quan hệ User/Cart, Product/CartItem.
- **apps/api/src/main.ts**: auto-load `.env` (dotenv), CORS.

## 8. Backend - Auth Guard / Module wiring
- **apps/api/src/app.module.ts**: import CartModule, PromosModule.
- **apps/api/src/orders/orders.module.ts**: import PromosModule.

## 9. Frontend - Giỏ hàng phân biệt theo user
- **apps/web/src/lib/cart.ts**
  - Thêm `normalizeUserId`, `cartStorageKey`, `getCurrentUserId`, `clearCartStorage`.
  - `readCart`/`writeCart` nhận tham số user; `clearCart` hỗ trợ storage.
  - `addItem` so sánh theo productId/size/toppings (bỏ sugar/ice).
  - Xóa `sugar`/`ice` khỏi `CartItem`.
- **apps/web/src/lib/cartApi.ts** (mới): `fetchUserCart`, `saveUserCart`, `clearUserCart`.
- **apps/web/src/app/cart/page.tsx**: load từ server khi login; sync PUT/DELETE; chặn thêm vượt stock.
- **apps/web/src/app/checkout/page.tsx**: dùng key theo user; sync server; xóa server cart sau order; fix lỗi redefine `token`.
- **apps/web/src/app/login/page.tsx**: lưu userId + load cart từ server.
- **apps/web/src/app/orders/page.tsx**: gọi `/orders/mine`.
- **apps/web/src/app/page.tsx**: cart count theo user key.
- **apps/web/src/components/Header.tsx**: logout xóa cart user + userId.
- **apps/web/src/components/ProductDetailModal.tsx**: chặn thêm vượt stock; xóa sugar/ice; sync server.

## 10. Frontend - Khác
- **apps/web/src/app/checkout/page.tsx**: fix lỗi redefine `token`.

## 11. Tests
- **tests/unit/orders.controller.spec.ts**: dùng admin token cho findAll/updateStatus.
- **tests/integration/orders.spec.ts**: dùng adminToken cho GET /orders và PATCH status.
- **tests/e2e/order-flow.spec.ts**: dùng adminToken cho order history.

## 12. CI/CD
- Thay `require()` bằng import trong orders/promos controller để pass lint.
- `.env`/`.env.example`: thêm ADMIN_ID, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME, ADMIN_TOKEN (long-lived).

## 13. Diagrams
- Cập nhật source `cart/cart-class-domain.puml` (Cart userId, quan hệ User 1--0..1 Cart).
- `order-history/sequence-order-history-list.puml`: dùng `/orders/mine` + auth token.
- `order-history/activity-diagram.puml`: dùng `/orders/mine`.
- Xóa và compile lại SVG từ puml.

## 14. Tài liệu
- `docs/audit-missing-checks.md`: audit thiếu sót nghiệp vụ.
- `docs/change-summary.md`: file này.