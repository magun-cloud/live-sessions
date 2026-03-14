FROM node:20-alpine

# node-pty requires build tools
RUN apk add --no-cache python3 make g++ bash

WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .

EXPOSE 4000
CMD ["node", "index.js"]
