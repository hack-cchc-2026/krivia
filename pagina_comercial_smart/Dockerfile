# Landing de SMART servida como sitio estático con nginx
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY smart.html /usr/share/nginx/html/index.html
COPY logo/ /usr/share/nginx/html/logo/

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
