# Aliyun OSS Deployment Configuration

## Prerequisites

1. **Aliyun Account**
   - OSS bucket
   - Redis instance (for index storage)
   - ECS or Function Compute (for server runtime)

2. **OSS Bucket Setup**
   ```bash
   # Create bucket via Aliyun Console or CLI
   aliyun oss mb oss://inkess-memory-production --region cn-hangzhou
   ```

3. **Redis Setup**
   ```bash
   # Create Redis instance via Aliyun Console
   # Note the connection string: redis://username:password@host:port
   ```

## Environment Variables

Create `.env.production`:

```bash
# OSS Configuration
OSS_ENDPOINT=https://oss-cn-hangzhou.aliyuncs.com
OSS_REGION=cn-hangzhou
OSS_BUCKET=inkess-memory-production
OSS_ACCESS_KEY_ID=your-access-key-id
OSS_ACCESS_KEY_SECRET=your-access-key-secret

# Redis Configuration
REDIS_URL=redis://username:password@host:port/0

# Server Configuration
API_KEY_SALT=your-random-salt-string
PORT=3456
NODE_ENV=production
```

## Deployment Options

### Option 1: ECS (Elastic Compute Service)

```bash
# 1. Build the server
cd code/packages/server
pnpm build

# 2. Upload to ECS
scp -r dist/ root@your-ecs-ip:/opt/inkess-memory/

# 3. Install dependencies on ECS
ssh root@your-ecs-ip
cd /opt/inkess-memory
npm install --production

# 4. Start with PM2
pm2 start dist/index.js --name inkess-memory-server
pm2 save
pm2 startup
```

### Option 2: Function Compute (Serverless)

```bash
# 1. Install Funcraft CLI
npm install -g @alicloud/fun

# 2. Create template.yml (see below)

# 3. Deploy
fun deploy
```

**template.yml:**
```yaml
ROSTemplateFormatVersion: '2015-09-01'
Transform: 'Aliyun::Serverless-2018-04-03'
Resources:
  inkess-memory:
    Type: 'Aliyun::Serverless::Service'
    Properties:
      Description: Inkess Memory Server
    inkess-memory-server:
      Type: 'Aliyun::Serverless::Function'
      Properties:
        Handler: index.handler
        Runtime: nodejs18
        CodeUri: ./dist
        MemorySize: 512
        Timeout: 30
        EnvironmentVariables:
          OSS_ENDPOINT: https://oss-cn-hangzhou.aliyuncs.com
          OSS_REGION: cn-hangzhou
          OSS_BUCKET: inkess-memory-production
          OSS_ACCESS_KEY_ID: ${OSS_ACCESS_KEY_ID}
          OSS_ACCESS_KEY_SECRET: ${OSS_ACCESS_KEY_SECRET}
          REDIS_URL: ${REDIS_URL}
          API_KEY_SALT: ${API_KEY_SALT}
      Events:
        httpTrigger:
          Type: HTTP
          Properties:
            AuthType: ANONYMOUS
            Methods: ['GET', 'POST', 'PUT', 'DELETE']
```

## Server Code Modifications

Update `code/packages/server/src/index.ts` to support Aliyun:

```typescript
import { createApp } from './app.js'
import { LocalStorage } from './storage/local.js'
import { S3CompatibleStorage } from './storage/s3-compatible.js'
import { RedisKV, KVIndexStorage } from './storage/kv.js'

const isAliyun = process.env.OSS_ENDPOINT?.includes('aliyuncs.com')

let storage
if (isAliyun) {
  // Aliyun OSS + Redis
  storage = new S3CompatibleStorage({
    endpoint: process.env.OSS_ENDPOINT!,
    region: process.env.OSS_REGION!,
    bucket: process.env.OSS_BUCKET!,
    accessKeyId: process.env.OSS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.OSS_ACCESS_KEY_SECRET!,
    pathStyle: true, // OSS uses path-style URLs
  })
} else {
  // Local development
  storage = new LocalStorage('./data')
}

const app = createApp({ storage })

const port = process.env.PORT || 3456
console.log(`Server starting on port ${port}`)
app.listen(port)
```

## Nginx Configuration (for ECS)

```nginx
server {
    listen 80;
    server_name api.inkess.com;

    location / {
        proxy_pass http://localhost:3456;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

## Monitoring

```bash
# View logs
pm2 logs inkess-memory-server

# Monitor resources
pm2 monit

# Restart
pm2 restart inkess-memory-server
```
