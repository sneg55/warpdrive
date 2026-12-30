FROM dxflrs/garage:v2.5.0 AS garage

FROM alpine:3
COPY --from=garage /garage /usr/local/bin/garage
COPY start.sh /start.sh
CMD ["sh", "/start.sh"]
