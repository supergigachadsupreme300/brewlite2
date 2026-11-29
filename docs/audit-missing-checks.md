# BrewLite - Audit: Missing Business Logic / Validation Checks

Scope: compare documented business rules in `docs/requirements/**` with implementation in `apps/api/src` and `apps/web/src`. No code was modified.

## Executive summary

Most core flows are implemented, but validation is uneven: several documented rules are only enforced on the client or not at all, stock/price checks are not atomic, and ownership/idempotency checks have gaps. The highest-risk gaps are order ownership filtering, client-controlled `userId`, loyalty redemption without balance verification, and cart/order price mismatch for size/topping surcharges.

## 1. Auth (and Loyalty)

Documented rules: FR-01..FR-11, NFR-01..NFR-07 (register validation, login, bcrypt, JWT, guards, `/auth/me`, client session, expiry, logout).

Status: **Partial**

Implemented:
- `apps/api/src/auth/auth.service.ts` `register()` validates name length, email format, password length, duplicate email.
- `apps/api/src/auth/auth.service.ts` `login()` uses bcrypt compare and generic error.
- `apps/api/src/auth/auth.guard.ts`, `admin.guard.ts`, `optional-auth.guard.ts` verify JWT.
- `apps/api/src/auth/auth.controller.ts` exposes `/auth/me`, `/auth/loyalty`, `/auth/loyalty/redeem`.

Missing checks:
- `apps/api/src/auth/auth.service.ts` `redeemLoyaltyPoints()` does not validate that `points` is a positive integer; negative/zero/NaN values can pass the `loyaltyPoints < points` check and corrupt balances.
- `apps/api/src/auth/auth.controller.ts` `redeem()` accepts an unvalidated `body: { points: number }` instead of a DTO; range/type checks are not enforced.
- `apps/api/src/auth/auth.service.ts` `addLoyaltyPoints()` does not validate `points` or user existence beyond a silent return.
- `apps/api/src/auth/auth.service.ts` `verifyToken()` trusts in-memory user list; deleted/unknown users handling and role freshness are not revalidated beyond existence.
- JWT secret falls back to a hard-coded dev value (`process.env.JWT_SECRET ?? 'brewlite-dev-secret'`), so missing env is not rejected (NFR-02).
- Loyalty state is in-memory only; restarts lose points/history (business data, not just validation).

## 2. Product

Documented rules: FR-PROD-01..07, NFR-PROD-01..05, BR-PROD-01..05.

Status: **Partial**

Implemented:
- `apps/api/src/products/products.controller.ts` and `products.service.ts` implement list/detail/create/update/remove/check-stock.
- DTOs validate price positive, stock integer >= 0, category enum.
- `findOne()` validates empty id.

Missing checks:
- `apps/api/src/products/dto/update-product.dto.ts` `name?` has `@IsString` but no `@IsNotEmpty`, so empty product names can be saved (BR-PROD-01).
- `apps/api/src/products/products.service.ts` `create()` and `update()` do not enforce product name uniqueness or id uniqueness (BR-PROD-01).
- `apps/api/src/products/products.service.ts` `checkStock()` treats `quantity <= 0` as available because `stock >= quantity` is true; should require `quantity >= 1`.
- `apps/api/src/products/products.service.ts` `update()` does not reconcile `isAvailable` with `stock`; an item can remain available with `stock = 0`.
- `apps/api/src/products/products.service.ts` `remove()` does not check whether the product is referenced by existing orders, risking dangling order items.
- `apps/api/src/products/products.service.ts` `findAll()` has no pagination/limit, which conflicts with NFR-PROD-01/performance expectations for large catalogs.

## 3. Product Detail

Documented rules: FR-PD-01..03, NFR-PD-01..03, product BR rules.

Status: **Partial**

Implemented:
- Web `apps/web/src/components/ProductDetailModal.tsx` fetches `GET /products/:id`, handles 404, disables add-to-cart when out of stock, caps quantity by stock.
- Backend `findOne()` returns 404 for missing id.

Missing checks:
- `apps/web/src/components/ProductDetailModal.tsx` `handleAddToCart()` does not re-check `quantity <= product.stock` before writing to cart; it relies only on UI button state.
- Size/topping surcharges are added to cart item `price` in the modal, but `apps/api/src/orders/orders.service.ts` `createOrder()` prices items from `Product.price` and ignores surcharges; the displayed checkout total and backend total diverge.
- `apps/api/src/products/products.service.ts` `findOne()` does not distinguish unavailable products; product detail remains accessible even when `isAvailable = false`.
- Product options (sugar/ice/toppings) are not validated or persisted by the order API.

## 4. Cart

Documented rules: FR-CART-01..11, NFR-CART-01..06, BR 1..7.

Status: **Partial**

Implemented:
- Web `apps/web/src/lib/cart.ts` validates parsed cart items (`productId`, `name`, `price`, `quantity > 0`).
- API `apps/api/src/cart/cart.controller.ts` and `cart.service.ts` store/retrieve/clear carts behind AuthGuard.
- DTO validates quantity >= 1 and size enum.

Missing checks:
- `apps/api/src/cart/cart.service.ts` `setCart()` trusts client-supplied `productId`, `quantity`, and any price passed from the web; it does not verify product existence, stock, or server price (NFR-CART-02).
- `apps/api/src/cart/dto/cart-item.dto.ts` `CartItemDto.productId` lacks `@IsNotEmpty`, so blank product ids can be stored.
- `apps/web/src/lib/cart.ts` `addItem()` and `updateQuantity()` do not enforce stock caps or prevent quantity from exceeding available stock.
- `apps/web/src/lib/cart.ts` `readCart()` does not validate stock or price against the product catalog.
- `apps/web/src/app/checkout/page.tsx` computes `subtotal` from client `item.price`, including surcharges, while the backend recomputes from `Product.price`; totals can disagree (see Product Detail).

## 5. Order

Documented rules: FR-06, FR-10, order context scope, BR-06, state machine.

Status: **Partial**

Implemented:
- `apps/api/src/orders/orders.service.ts` `createOrder()` validates non-empty cart, customer name/phone, pickup/table, item quantity/size, stock, promo code, and state machine.
- `apps/api/src/orders/orders.service.ts` `assertTransition()` enforces documented transitions.
- `apps/api/src/orders/orders.controller.ts` attaches `userId` from JWT when present.

Missing checks:
- `apps/api/src/orders/dto/create-order.dto.ts` `CreateOrderItemDto.quantity` uses `@IsNumber()` + `@Min(1)` but not `@IsInt()`, so fractional quantities are accepted.
- `apps/api/src/orders/orders.service.ts` `createOrder()` does not check `product.isAvailable`; unavailable products with stock > 0 can still be ordered.
- `apps/api/src/orders/orders.service.ts` `createOrder()` redeems loyalty points and adds the discount before verifying `authService.redeemLoyaltyPoints()` succeeded; if redemption fails, the discount is still applied.
- `apps/api/src/orders/orders.controller.ts` allows client-supplied `userId` in the DTO to be used when no authenticated user is present, enabling userId spoofing.
- `apps/api/src/orders/orders.service.ts` `findAll()` returns orders with no `userId` to any caller (`!o.userId || o.userId === userId`), and `findOne()` skips ownership checks when `order.userId` is absent; unowned/anonymous orders are readable by anyone.
- `apps/api/src/orders/orders.service.ts` `createOrder()` decrements stock in a separate loop after validation, without an atomic transaction/rollback on later failures (promo/loyalty errors after decrement).
- `apps/api/src/orders/orders.service.ts` `updateStatus()` defaults `isAdmin = true`, so internal/unauthenticated callers can bypass admin restrictions unless the controller passes the flag.
- `apps/api/src/orders/orders.service.ts` `createOrder()` does not validate `note` length or `tableNumber` length.

## 6. Payment

Documented rules: PAY-FR-01..PAY-FR-10, PAY-NFR-01..06.

Status: **Partial**

Implemented:
- `apps/api/src/payments/payments.service.ts` checks order existence, ownership, method match, idempotency key reuse, order state, mock charge result, and updates order status.
- `apps/api/src/payments/create-payment.dto.ts` validates required fields and enums.
- Failed payments allow retry; successful payments award loyalty points.

Missing checks:
- `apps/api/src/payments/payments.service.ts` stores idempotency results in a global `Map` keyed only by `idempotencyKey`; different users can collide/reuse keys. Should scope by user/order.
- `apps/api/src/payments/payments.service.ts` does not reject payments for orders with non-positive totals or already completed/cancelled states beyond the current PENDING/PAYMENT_FAILED check (covered, but zero-total orders still payable).
- `apps/api/src/payments/payments.service.ts` payment and idempotency state are in-memory; restarts lose payment history and replay protection.
- `apps/api/src/payments/payments.service.ts` `createPayment()` calls `ordersService.findOne(input.orderId, userId)` with default `isAdmin = true`, then manually checks ownership; missing-user orders are treated as payable by anyone.
- `apps/api/src/payments/create-payment.dto.ts` requires `mockOutcome`, so the client chooses success/failure; acceptable for MVP mock but should be clearly constrained to demo/admin use in production.

## 7. Promo / Loyalty

Documented rules: promo codes in order SRS; loyalty endpoints in Auth.

Status: **Partial**

Implemented:
- `apps/api/src/promos/promos.service.ts` validates code uniqueness, expiry, date ordering.
- `apps/api/src/orders/orders.service.ts` validates promo existence/expiry and per-user single use.
- Loyalty points are awarded on successful payment and redeemable at checkout.

Missing checks:
- `apps/api/src/promos/promos.service.ts` `create()` and `update()` do not validate percent `value <= 100`, allowing discounts over 100%.
- `apps/api/src/promos/promos.controller.ts` `getAll()` returns expired promos to customers; should filter to active promos for non-admin.
- `apps/api/src/promos/dto/promo.dto.ts` allows `value = 0` and does not constrain percent values.
- `apps/api/src/auth/auth.service.ts` loyalty redemption lacks positive-integer and balance validation (see Auth).
- `apps/api/src/orders/orders.service.ts` promo usage tracking (`usedPromos`) is in-memory and keyed by userId or phone, so it is not durable and can be bypassed across restarts or by switching identifiers.
- Loyalty points redemption in `createOrder()` is not validated against the user's actual balance before applying the discount (see Order).

## Prioritized recommended fixes

### P0 (security / money correctness)
1. Scope order and payment access by authenticated user; fix `findAll`/`findOne` ownership in `apps/api/src/orders/orders.service.ts`.
2. Prevent client-controlled `userId` in `apps/api/src/orders/orders.controller.ts` / `create-order.dto.ts`.
3. Validate loyalty redemption balance before applying discount in `apps/api/src/orders/orders.service.ts` and `apps/api/src/auth/auth.service.ts`.
4. Make cart/order totals consistent for size/topping surcharges, or reject surcharges server-side; `apps/web/src/components/ProductDetailModal.tsx`, `apps/api/src/orders/orders.service.ts`.
5. Scope payment idempotency keys by user/order in `apps/api/src/payments/payments.service.ts`.

### P1 (data integrity / documented rules)
6. Add `@IsInt()` to order item quantity in `apps/api/src/orders/dto/create-order.dto.ts`.
7. Reject unavailable products in `createOrder()` (`apps/api/src/orders/orders.service.ts`).
8. Fix `checkStock()` for non-positive quantities (`apps/api/src/products/products.service.ts`).
9. Add `@IsNotEmpty` to product name update and cart item productId (`apps/api/src/products/dto/update-product.dto.ts`, `apps/api/src/cart/dto/cart-item.dto.ts`).
10. Validate percent promo value <= 100 and filter expired promos for customers (`apps/api/src/promos/promos.service.ts`, `promos.controller.ts`).
11. Validate loyalty redeem points as positive integer via DTO (`apps/api/src/auth/auth.controller.ts`).

### P2 (robustness / performance)
12. Add atomic transaction/rollback for stock decrement in `createOrder()`.
13. Add pagination/limits to product listing.
14. Persist carts/orders/payments/promo usage/loyalty (replace in-memory stores).
15. Enforce cart stock/price validation in `CartsService.setCart()`.
16. Make `updateStatus()` admin flag default false and require explicit authorization.