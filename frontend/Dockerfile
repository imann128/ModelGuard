# Punch-list item 6: containerize the app itself -- frontend half.
# Multi-stage on purpose here (unlike the backend's single stage): the
# builder needs the full Node toolchain to produce dist/, but the served
# image only ever needs to hand those static files to a browser, so the
# final image is nginx + the build output, nothing else -- no source, no
# node_modules, no Node runtime at all in what actually ships.
FROM node:22-alpine AS build

WORKDIR /app

# package.json + lockfile first so `npm ci` only reruns when dependencies
# actually change, same layer-caching reasoning as the backend Dockerfile.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:1.27-alpine

COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
