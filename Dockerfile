# Use a lightweight Node.js image 
FROM node:24-alpine

# Set working directory
WORKDIR /src

# Set environment variables
ENV NODE_ENV="production"

# Copy package*.json and .env dependencies
COPY package*.json ./
# Non-secret defaults only: the app refuses to start until the default secrets are replaced (mount .env or use -e)
COPY .env.template ./.env

# Install necessary system packages
RUN apk add --no-cache bash vim

# Install dependencies
RUN npm ci --omit=dev --loglevel=error && \
    npm cache clean --force && \
    rm -rf /tmp/* /var/tmp/* /usr/share/doc/*

# Copy the application code, already owned by the runtime user
COPY --chown=node:node frontend frontend
COPY --chown=node:node backend backend
COPY --chown=node:node database/migrations database/migrations
COPY --chown=node:node database/migrate-mongo-config-template.js database/

# Run as the non-root "node" user (uid/gid 1000) shipped with the base image
USER node

# Healthy when the server answers and MongoDB is connected
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD ["node", "backend/healthcheck.js"]

# Start node directly, so it receives the stop signal and can finish running work
CMD ["node", "backend/server.js"]
