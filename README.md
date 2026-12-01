# BrewLite

BrewLite là ứng dụng đặt hàng cà phê và thanh toán tại quầy, được lên kế hoạch theo kiến trúc modular monolith nhẹ. Repository này được tổ chức để hỗ trợ phát triển frontend và backend song song, điều phối local bằng Docker và chuẩn bị triển khai lên AWS EC2.

## Công nghệ sử dụng

- Frontend: Next.js + TypeScript
- Backend: NestJS + TypeScript
- Database: PostgreSQL
- ORM: Prisma-ready
- Containerization: Docker và Docker Compose
- CI: GitHub Actions
- Hạ tầng mục tiêu: AWS EC2 + ECR + EBS + Nginx + CloudWatch

## Cấu trúc repository

```text
brewlite/
├── apps/
│   ├── web/
│   │   ├── src/
│   │   ├── public/
│   │   ├── package.json
│   │   └── Dockerfile
│   └── api/
│       ├── src/
│       ├── test/
│       ├── prisma/
│       ├── package.json
│       └── Dockerfile
├── docs/
│   ├── requirements/
│   ├── diagrams/
│   ├── architecture/
│   ├── traceability-matrix.md
│   └── deployment.md
├── tests/
│   ├── integration/
│   └── e2e/
├── .github/
│   └── workflows/
│       └── ci-cd.yml
├── docker-compose.yml
├── .env.example
├── .gitignore
├── README.md
└── package.json
```

## Yêu cầu trước khi chạy

- Node.js 20+
- npm 10+
- Docker Desktop hoặc Docker Engine
- Docker Compose v2
- PostgreSQL client (tùy chọn, để kiểm tra thủ công)

## Cài đặt dependencies

```bash
npm install
npm install --workspace @brewlite/web
npm install --workspace @brewlite/api
```

## Cấu hình môi trường

Sao chép file môi trường mẫu và điều chỉnh giá trị cần thiết:

```bash
cp .env.example .env
```

Các giá trị chính bao gồm:

- `NEXT_PUBLIC_API_URL`
- `API_PORT`
- `WEB_PORT`
- `DATABASE_URL`
- `POSTGRES_DB`
- `POSTGRES_USER`
- `POSTGRES_PASSWORD`
- `JWT_SECRET`

Không commit secret hoặc private key thực tế vào repository.

## Chạy local

### Frontend

```bash
npm run dev:web
```

### Backend

```bash
npm run dev:api
```

### Full stack local bằng Docker Compose

```bash
docker compose up --build
```

Stack bao gồm:

- `web` tại `http://localhost:3000`
- `api` tại `http://localhost:3001`
- `db` tại `localhost:5432`

## Database và Prisma

MVP hiện lưu dữ liệu runtime trong bộ nhớ. PostgreSQL và Prisma được chuẩn bị như tầng lưu trữ mục tiêu (`apps/api/prisma/schema.prisma`, `docker/postgres/init.sql`) nhưng chưa được kết nối trong runtime của API.

Nếu Prisma được bật trong backend, giữ schema và migration trong `apps/api/prisma` và chạy:

```bash
cd apps/api
npx prisma migrate dev
npx prisma generate
```

## Health check

API cung cấp endpoint kiểm tra trạng thái:

```bash
curl http://localhost:3001/health
```

## Lint, Test và Build

```bash
npm run lint
npm run test
npm run build
```

## GitHub Actions CI/CD

Repository có workflow tại `.github/workflows/ci-cd.yml`, chạy theo thứ tự:

1. Install
2. Lint
3. Unit test
4. Build

Workflow này chạy trên push và pull request với Node.js 20.

## Toàn bộ stack bằng Docker (khuyến nghị)

Chạy toàn bộ stack (web + API + PostgreSQL, có dữ liệu seed):

```bash
docker compose up --build -d
```

Dịch vụ:

- Web: http://localhost:3000
- API: http://localhost:3001 (health: http://localhost:3001/health)
- Database: localhost:5432 (user: brewlite, password: brewlite, db: brewlite)

Database được seed tự động ở lần chạy đầu với sản phẩm qua `docker/postgres/init.sql`. Lưu ý: runtime API hiện lưu dữ liệu trong bộ nhớ; việc seed PostgreSQL chuẩn bị cho tầng lưu trữ mục tiêu.

Dừng stack:

```bash
docker compose down
```

Reset database (xóa volume):

```bash
docker compose down -v
```

## Xác thực

- Đăng ký/đăng nhập tại http://localhost:3000/login
- JWT được lưu trong `localStorage` (`token` / `brewlite_jwt`) và gửi dưới dạng Bearer token.
- Bắt buộc cho: đặt đơn, xem lịch sử đơn, thanh toán.
- Menu và chi tiết sản phẩm vẫn public.

## Tài khoản test (seeded)

Khi khởi động, API seed các tài khoản sau (có thể override qua env `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CUSTOMER_EMAIL`, `CUSTOMER_PASSWORD`):

| Role | Email | Password | Ghi chú |
|------|-------|----------|---------|
| Admin | `admin@brewlite.com` | `admin123` | Quyền admin đầy đủ (quản lý sản phẩm, đơn, promo) |
| Customer | `customer@brewlite.com` | `customer123` | Seed với 7 đơn bao phủ mọi trạng thái |

Tài khoản customer có đơn ở mọi trạng thái để test state machine:
`PENDING`, `PAID`, `PREPARING`, `READY`, `COMPLETED`, `PAYMENT_FAILED`, `CANCELLED`.

Admin token để test API (long-lived, xem `.env` `ADMIN_TOKEN`):
```
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhZG1pbi11c2VyLWlkIiwiZW1haWwiOiJhZG1pbkBicmV3bGl0ZS5jb20iLCJuYW1lIjoiQnJld0xpdGUgQWRtaW4iLCJpYXQiOjE3OTU4NzYyNTgsImV4cCI6MjExMTIzNjI1OH0.raQilrfPI87d3teer9YXIbtUTuAdBc0Xy6jLWE14PTw
```

## Kiểm thử

```bash
npm run test          # toàn bộ backend tests (unit + integration)
npm run lint          # lint web + api
npm run build         # build web + api
```

## Triển khai (AWS EC2 + ECR) — kế hoạch mục tiêu

Xem `docs/deployment.md` để biết kế hoạch đầy đủ. Đây là mục tiêu triển khai, không phải môi trường production đã được provision. Tóm tắt:

1. Build & push image:
   ```bash
   docker build -t <ecr_registry>/brewlite:<sha> ./apps/api
   docker push <ecr_registry>/brewlite:<sha>
   ```
2. Trên EC2 (SSH):
   ```bash
   docker pull <ecr_registry>/brewlite:<sha>
   docker stop brewlite-api || true
   docker rm brewlite-api || true
   docker run -d --name brewlite-api -p 3001:3001 --env-file /opt/brewlite/.env <ecr_registry>/brewlite:<sha>
   ```
3. Kiểm tra: `curl http://<host>:3001/health`

CI/CD: `.github/workflows/ci-cd.yml` (install → lint → test → build) và `.github/workflows/ci-cd.yml` (quality gate → build/push image → deploy → smoke test → rollback).

## Rollback

- Deploy lại image tag trước đó từ ECR:
  ```bash
  docker stop brewlite-api && docker rm brewlite-api
  docker run -d --name brewlite-api -p 3001:3001 --env-file /opt/brewlite/.env <ecr_registry>/brewlite:<previous_sha>
  ```
- Hoặc revert về commit Git đã biết là ổn định và build lại.
- Khôi phục PostgreSQL từ EBS snapshot nếu cần.

## Cập nhật và rollback

- Cập nhật phiên bản ứng dụng qua commit Git có version và pull request.
- Dùng nhánh `main` ổn định và feature branch.
- Roll back bằng cách checkout commit ổn định gần nhất hoặc deploy image tag trước đó từ ECR.
- Giữ backup database cho PostgreSQL persistent volumes và áp dụng quy trình khôi phục trước khi cutover production.

## Ghi chú

Repository này hiện chứa cấu trúc tổ chức và skeleton dự án cần thiết. Mọi production application code, business logic và implementation chi tiết theo framework nên được giữ ở vị trí source hiện có và đồng bộ với cấu trúc trên mà không thay đổi hành vi gốc.
