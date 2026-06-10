# Dockerfile — builds the Keino demo into a portable container image.
# This same image runs locally (docker-compose) and on DigitalOcean App Platform.

FROM node:18-slim

WORKDIR /app

# Install dependencies first (better build caching).
COPY package*.json ./
RUN npm install --omit=dev

# Copy the rest of the app.
COPY . .

EXPOSE 8080

CMD ["npm", "start"]
