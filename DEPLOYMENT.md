# Deployment Guide

## Backend Deployment (Render)

### 1. Prerequisites
- GitHub account connected to Render
- MongoDB Atlas cluster setup (already configured)

### 2. Deploy to Render

#### Option A: Using Render Dashboard
1. Go to [https://render.com](https://render.com)
2. Sign in with GitHub
3. Click **New +** → **Web Service**
4. Connect your repository: `Chanikyachowdarysamineni/Safe-Chat-AI`
5. Configure the service:
   - **Name**: `safe-chat-backend`
   - **Region**: Oregon (US West)
   - **Branch**: `main`
   - **Root Directory**: `backend`
   - **Runtime**: Node
   - **Build Command**: `npm install`
   - **Start Command**: `node index.js`
   - **Plan**: Free

6. Add Environment Variables:
   ```
   MONGO_URI=mongodb+srv://chanikyachowdary87:Chani8877@cluster0.ah5oe57.mongodb.net/safe-chat-ai?retryWrites=true&w=majority
   JWT_SECRET=safe_chat_ai_secret_key_2024_production_change_this
   PORT=10000
   NODE_ENV=production
   ```

7. Click **Create Web Service**

#### Option B: Using render.yaml (Infrastructure as Code)
1. The `render.yaml` file is already configured in the repository root
2. Go to Render Dashboard → **New +** → **Blueprint**
3. Connect repository and select the `render.yaml` file
4. Add the environment variables in the Render dashboard
5. Click **Apply**

### 3. Get Backend URL
After deployment completes, your backend will be available at:
```
https://safe-chat-backend.onrender.com
```

---

## Frontend Deployment (Netlify)

### 1. Prerequisites
- Netlify account
- Backend deployed and URL available

### 2. Update Environment Variables
Before deploying, update the frontend `.env` file with your backend URL:

```bash
VITE_BACKEND_URL=https://safe-chat-backend.onrender.com
```

### 3. Deploy to Netlify

#### Option A: Using Netlify Dashboard
1. Go to [https://netlify.com](https://netlify.com)
2. Sign in with GitHub
3. Click **Add new site** → **Import an existing project**
4. Choose GitHub and select: `Chanikyachowdarysamineni/Safe-Chat-AI`
5. Configure build settings:
   - **Base directory**: `frontend`
   - **Build command**: `npm install && npm run build`
   - **Publish directory**: `frontend/dist`
   
6. Add Environment Variables:
   ```
   VITE_BACKEND_URL=https://safe-chat-backend.onrender.com
   VITE_SUPABASE_URL=https://btldyzppvjhvtzadxugw.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ0bGR5enBwdmpodnR6YWR4dWd3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjEzMzk1NDgsImV4cCI6MjA3NjkxNTU0OH0.p_kVxTNy-rCGk1r4BKbQ-uolSbdPi969ff6QOGWXvPA
   ```

7. Click **Deploy site**

#### Option B: Using Netlify CLI
```bash
# Install Netlify CLI
npm install -g netlify-cli

# Login to Netlify
netlify login

# Build the frontend
cd frontend
npm install
npm run build

# Deploy
netlify deploy --prod --dir=dist
```

#### Option C: Using netlify.toml (Already Configured)
The `netlify.toml` file is already in the repository root. Simply:
1. Connect your repository to Netlify
2. Netlify will automatically detect the configuration
3. Add environment variables
4. Deploy

### 4. Get Frontend URL
After deployment completes, your frontend will be available at:
```
https://your-site-name.netlify.app
```

You can configure a custom domain in Netlify settings.

---

## Post-Deployment Steps

### 1. Update Backend CORS
Update the backend CORS configuration to allow your Netlify domain:

```javascript
// In backend/index.js
app.use(cors({
  origin: ['https://your-site-name.netlify.app', 'http://localhost:8080'],
  credentials: true
}));
```

### 2. Update Socket.io CORS
```javascript
// In backend/index.js
const io = new IOServer(server, {
  cors: {
    origin: ['https://your-site-name.netlify.app', 'http://localhost:8080'],
    credentials: true
  }
});
```

### 3. Test the Deployment
1. Visit your Netlify URL
2. Create an account
3. Test sending messages
4. Verify Socket.io connection (check connection status indicator)
5. Test typing indicators and presence features

---

## Troubleshooting

### Backend Issues
- **MongoDB Connection**: Ensure MongoDB Atlas allows connections from anywhere (0.0.0.0/0) or add Render IPs
- **Port Issues**: Render uses PORT environment variable automatically
- **Logs**: Check Render dashboard logs for errors

### Frontend Issues
- **CORS Errors**: Update backend CORS configuration with Netlify URL
- **Socket Connection**: Ensure VITE_BACKEND_URL uses https:// and correct domain
- **Build Failures**: Check Node version compatibility (use Node 18+)

### Common Issues
- **503 Errors**: Render free tier sleeps after 15 minutes of inactivity. First request will wake it up (takes ~30 seconds)
- **Environment Variables**: Ensure all required variables are set in both platforms
- **Mixed Content**: Always use HTTPS URLs for backend when frontend is on HTTPS

---

## Monitoring

### Backend Health Check
```
GET https://safe-chat-backend.onrender.com/api/health
```

Should return: `{"ok": true}`

### Check Logs
- **Render**: Dashboard → Service → Logs tab
- **Netlify**: Dashboard → Site → Deploys → Deploy log

---

## Continuous Deployment

Both platforms are configured for automatic deployment:
- **Render**: Auto-deploys on push to `main` branch (backend)
- **Netlify**: Auto-deploys on push to `main` branch (frontend)

To disable auto-deploy:
- **Render**: Service Settings → Auto-Deploy
- **Netlify**: Site Settings → Build & Deploy → Build settings

---

## Cost Estimate

### Free Tier Limits
- **Render Free**: 750 hours/month, sleeps after 15 min inactivity
- **Netlify Free**: 100 GB bandwidth/month, unlimited sites
- **MongoDB Atlas Free**: 512 MB storage, shared cluster

### Upgrading
- Consider upgrading if you need:
  - No sleep time (Render: $7/month)
  - More bandwidth (Netlify: $19/month)
  - More storage (MongoDB: $9/month)
