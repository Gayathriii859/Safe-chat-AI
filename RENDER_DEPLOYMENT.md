# Render Deployment Guide - SafeChat Backend

## Problem
Backend deployment fails with:
```
❌ FATAL: REFRESH_TOKEN_SECRET environment variable is required
```

## Solution

### Step 1: Generate Secure Secrets

Run this locally to generate secure random secrets:

```bash
# Generate JWT_SECRET (copy the output)
node -e "console.log('JWT_SECRET:', require('crypto').randomBytes(32).toString('hex'))"

# Generate REFRESH_TOKEN_SECRET - MUST BE DIFFERENT (copy the output)
node -e "console.log('REFRESH_TOKEN_SECRET:', require('crypto').randomBytes(32).toString('hex'))"
```

**Example Output:**
```
JWT_SECRET: a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6a7b8c9
REFRESH_TOKEN_SECRET: z9y8x7w6v5u4t3s2r1q0p9o8n7m6l5k4j3i2h1g0f9e8d7c6b5a4z3y2x1w0
```

### Step 2: Add Environment Variables on Render

1. Go to [render.com/dashboard](https://render.com/dashboard)
2. Click your **backend service**
3. Click **Settings**
4. Scroll to **Environment**
5. Click **Add Environment Variable**

### Step 3: Add Required Variables

Add these variables (replace with your actual values):

| Variable | Value | Required |
|----------|-------|----------|
| `JWT_SECRET` | `a1b2c3d4...` (from Step 1) | ✅ YES |
| `REFRESH_TOKEN_SECRET` | `z9y8x7w6...` (from Step 1, DIFFERENT from JWT_SECRET) | ✅ YES |
| `MONGO_URI` | Your MongoDB Atlas connection string | ✅ YES |
| `GOOGLE_CLIENT_ID` | Your Google OAuth client ID | ✅ YES |
| `SENDGRID_API_KEY` | Your SendGrid API key | ✅ YES |
| `FRONTEND_URL` | Your frontend domain (e.g., `https://your-app.netlify.app`) | ⚠️ Recommended |
| `NODE_ENV` | `production` | ⚠️ Recommended |
| `PORT` | `4000` | ⚠️ Optional (defaults to 4000) |

### Step 4: Deploy

**Option A: Automatic Deploy (Recommended)**
- Push new code to GitHub
- Render will automatically redeploy

**Option B: Manual Deploy**
- On Render dashboard → Click **Manual Deploy**

### Step 5: Monitor Logs

1. Go to your service on Render
2. Click **Logs** tab
3. Watch for deployment progress

**Success indicators:**
```
✓ Backend listening on port 4000
✓ Connected to MongoDB
```

**Error indicators (fix these):**
```
❌ FATAL: REFRESH_TOKEN_SECRET environment variable is required
❌ FATAL: JWT_SECRET and REFRESH_TOKEN_SECRET must be different
❌ FATAL: JWT_SECRET must be at least 32 characters
```

---

## Environment Variables Reference

### Critical (Must Set)
- **JWT_SECRET** - 32+ character random string for access tokens
- **REFRESH_TOKEN_SECRET** - 32+ character random string (DIFFERENT from JWT_SECRET)
- **MONGO_URI** - MongoDB connection string

### Important (Recommended)
- **GOOGLE_CLIENT_ID** - From Google Console
- **SENDGRID_API_KEY** - From SendGrid dashboard
- **FRONTEND_URL** - Your frontend domain

### Optional
- **NODE_ENV** - Set to `production` for production deployments
- **PORT** - Server port (defaults to 4000)
- **RATE_LIMIT_WINDOW_MS** - Rate limiting window in ms
- **RATE_LIMIT_MAX_REQUESTS** - Max requests per window

---

## MongoDB Atlas Setup

If you don't have MongoDB:

1. Go to [mongodb.com/cloud/atlas](https://www.mongodb.com/cloud/atlas)
2. Create free cluster
3. Create database user
4. Get connection string: `mongodb+srv://user:password@cluster.mongodb.net/safe-chat-ai`
5. Add connection string as `MONGO_URI` on Render

---

## Troubleshooting

### Deployment Still Failing?

1. **Check logs** on Render dashboard
2. **Verify all required variables** are set (JWT_SECRET, REFRESH_TOKEN_SECRET, MONGO_URI)
3. **Verify secrets are different**: JWT_SECRET ≠ REFRESH_TOKEN_SECRET
4. **Verify secret length**: Both must be ≥32 characters
5. **Test locally** with `.env` file:
   ```bash
   # Copy .env.example to .env
   cp backend/.env.example backend/.env
   
   # Edit .env with your values
   nano backend/.env
   
   # Test locally
   cd backend
   npm start
   ```

### MongoDB Connection Issues?

- Check connection string format
- Verify database user credentials
- Check IP whitelist on MongoDB Atlas (allow 0.0.0.0/0 for Render)

### Still Need Help?

Check Render logs:
- Render Dashboard → Your Service → Logs
- Look for specific error messages

---

## Security Notes

✅ **Never commit `.env` file** to GitHub
✅ **Always use strong, random secrets** (32+ characters)
✅ **Keep JWT_SECRET and REFRESH_TOKEN_SECRET different**
✅ **Rotate secrets periodically** in production
✅ **Use HTTPS only** in production (Render provides this automatically)
