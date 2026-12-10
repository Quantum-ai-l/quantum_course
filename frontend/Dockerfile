FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS dev
COPY package.json pnpm-lock.yaml* ./
RUN pnpm install
COPY . .
EXPOSE 3000
CMD ["pnpm", "dev"]

FROM dev AS build
# Next.js вшивает эти адреса в сборку, поменять их при запуске уже нельзя
ARG NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
ARG API_INTERNAL_URL=http://backend:8000/api/v1
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL API_INTERNAL_URL=$API_INTERNAL_URL
# Better Auth требует переменные при сборке; к базе не подключается, настоящие задаются при запуске
RUN BETTER_AUTH_SECRET=build-only-secret-not-used-at-runtime-000000 \
    BETTER_AUTH_URL=http://localhost:3000 \
    AUTH_DATABASE_URL=postgres://build:build@localhost:5432/build \
    pnpm build

FROM base AS prod
ENV NODE_ENV=production
COPY --from=build /app ./
EXPOSE 3000
CMD ["pnpm", "start"]
