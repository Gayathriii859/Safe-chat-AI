# Quick Deployment Guide

## 🚀 Deploy in 5 Minutes

### Prerequisites
- Git repository pushed to GitHub
- Accounts on [Render.com](https://render.com) and [Netlify.com](https://netlify.com)

---

## Backend (Render)

### Quick Deploy Button
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy)

### Manual Deploy
1. **Go to Render**: https://render.com
2. **New Web Service** → Connect GitHub → Select `Safe-Chat-AI`
3. **Configure**:
   - Name: `safe-chat-backend`
   - Root Directory: `backend`
   - Build: `npm install`
   - Start: `node index.js`
4. **Environment Variables**:
   ```
   MONGO_URI=mongodb+srv://chanikyachowdary87:Chani8877@cluster0.ah5oe57.mongodb.net/safe-chat-ai
   JWT_SECRET=your_secure_secret_key_here
   PORT=10000
   ```
5. **Deploy** → Wait 2-3 minutes
6. **Copy URL**: `https://safe-chat-backend.onrender.com`

---

## Frontend (Netlify)

### Quick Deploy Button
[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start)

### Manual Deploy
1. **Go to Netlify**: https://netlify.com
2. **New Site** → Import from Git → Select `Safe-Chat-AI`
3. **Configure**:
   - Base: `frontend`
   - Build: `npm install && npm run build`
   - Publish: `dist`
4. **Environment Variables**:
   ```
   VITE_BACKEND_URL=https://safe-chat-backend.onrender.com
   VITE_SUPABASE_URL=https://btldyzppvjhvtzadxugw.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
   ```
5. **Deploy** → Wait 1-2 minutes
6. **Copy URL**: `https://your-app.netlify.app`

---

## Post-Deployment

### Update MongoDB Access
1. Go to MongoDB Atlas
2. Network Access → Add IP: `0.0.0.0/0` (Allow from anywhere)

### Test Deployment
1. Visit your Netlify URL
2. Create account
3. Send a test message
4. Check connection status (should show "Connected")

---

## Common Issues

### "Unable to connect"
- Check VITE_BACKEND_URL is correct
- Ensure backend is deployed and running

### "CORS Error"
- Backend CORS already configured for `.netlify.app`
- If using custom domain, update `allowedOrigins` in backend/index.js

### "503 Service Unavailable"
- Render free tier sleeps after 15 min
- First request wakes it (takes ~30 sec)

---

## Need Help?

See detailed guide: [DEPLOYMENT.md](./DEPLOYMENT.md)
