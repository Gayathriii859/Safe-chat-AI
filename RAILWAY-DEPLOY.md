# Railway Deployment Guide

## 🚂 Deploy Backend to Railway

Railway offers automatic deployment with excellent developer experience and free tier.

### Quick Deploy (Recommended)

#### Option 1: One-Click Deploy
[![Deploy on Railway](https://railway.app/button.svg)](https://railway.app/template)

#### Option 2: Manual Deploy via Dashboard

1. **Go to Railway**: https://railway.app

2. **Sign in with GitHub**

3. **New Project** → **Deploy from GitHub repo**

4. **Select Repository**: `Chanikyachowdarysamineni/Safe-Chat-AI`

5. **Configure Service**:
   - Railway will auto-detect the Node.js backend
   - Root directory: `backend`
   - Start command: `node index.js`

6. **Add Environment Variables**:
   Click on your service → Variables tab → Add the following:
   
   ```
   MONGO_URI=mongodb+srv://chanikyachowdary87:Chani8877@cluster0.ah5oe57.mongodb.net/safe-chat-ai?retryWrites=true&w=majority
   JWT_SECRET=safe_chat_ai_railway_production_secret_key_2024
   NODE_ENV=production
   ```

7. **Deploy**:
   - Railway will automatically deploy
   - Build time: ~2-3 minutes
   - Your backend will be available at: `https://[your-service].up.railway.app`

8. **Enable Public Domain**:
   - Go to your service → Settings
   - Click "Generate Domain" under Networking
   - Copy your public URL (e.g., `https://safe-chat-backend-production.up.railway.app`)

---

## Update Frontend

After deploying, update your Netlify frontend environment variable:

```
VITE_BACKEND_URL=https://[your-service].up.railway.app
```

Then redeploy your Netlify site.

---

## Railway Features

### Advantages:
- ✅ **Automatic HTTPS** - SSL certificates included
- ✅ **No sleep time** - Always online (unlike Render free tier)
- ✅ **Fast deployments** - Average 1-2 minutes
- ✅ **Auto-deploy from Git** - Push to deploy
- ✅ **Built-in monitoring** - Logs and metrics
- ✅ **PostgreSQL/Redis** - Easy to add if needed

### Free Tier:
- $5 free credit per month
- Pay-as-you-go after that
- No sleep time on free tier
- Automatic scaling

---

## CLI Deployment (Alternative)

### Install Railway CLI:
```bash
npm install -g @railway/cli
```

### Login:
```bash
railway login
```

### Deploy:
```bash
cd backend
railway init
railway up
```

### Add Environment Variables:
```bash
railway variables set MONGO_URI="mongodb+srv://..."
railway variables set JWT_SECRET="your_secret_key"
railway variables set NODE_ENV="production"
```

### Open Dashboard:
```bash
railway open
```

---

## Post-Deployment

### 1. Test Backend Health
```bash
curl https://[your-service].up.railway.app/api/health
```

Should return: `{"ok":true}`

### 2. Update CORS (if needed)
The backend is already configured to accept `.netlify.app` domains and Railway domains.

### 3. MongoDB Access
Ensure MongoDB Atlas allows connections from anywhere:
- Go to MongoDB Atlas
- Network Access → Add IP: `0.0.0.0/0`

---

## Monitoring & Logs

### View Logs:
1. Railway Dashboard → Your Service → Deployments
2. Click on active deployment
3. View real-time logs

### View Metrics:
- CPU usage
- Memory usage
- Network traffic
- Request count

---

## Custom Domain (Optional)

1. Go to your service → Settings → Networking
2. Add custom domain
3. Update DNS records as shown
4. Railway handles SSL automatically

---

## Troubleshooting

### "Connection refused"
- Check if service is running in Railway dashboard
- Verify environment variables are set
- Check logs for errors

### "CORS Error"
- Verify VITE_BACKEND_URL in Netlify matches Railway URL
- Check backend CORS configuration includes your frontend domain

### "Database connection failed"
- Verify MONGO_URI is correct
- Check MongoDB Atlas network access settings
- Ensure connection string includes database name

---

## Cost Estimation

### Free Tier:
- $5 monthly credit (no credit card required initially)
- ~500 hours of usage on basic plan
- Pay only for what you use

### After Free Tier:
- ~$0.01 per hour for basic backend
- ~$5-10/month for typical usage

---

## Support

- Railway Docs: https://docs.railway.app
- Railway Discord: https://discord.gg/railway
- Status Page: https://status.railway.app
