# Sub-Centre Delivery Report Portal — GitHub & Vercel Ready

Full-stack verification portal (Node.js/Express Serverless API + MongoDB Atlas + Tailwind CSS) pre-configured for **one-click GitHub → Vercel deployment**.

## Deploy to Vercel via GitHub
1. Extract this ZIP and push all files (including `vercel.json`, `api/`, `models/`, `public/`, `package.json`) to a **GitHub repository**.
2. Go to [vercel.com](https://vercel.com) → **Add New Project** → import your GitHub repository.
3. Under **Environment Variables**, add:
   - `MONGODB_URI` = your **MongoDB Atlas connection string (URN/URI)**
   - `LOCK_PASSWORD` = `121`
4. Click **Deploy**.
   - In MongoDB Atlas **Network Access**, allow access from `0.0.0.0/0` so Vercel serverless functions can connect.
5. Open your deployed Vercel URL, click **Admin Upload Excel**, upload `Sub_Centre_Delivery_Report_Apr_to_Nov_2026_v4_Linked.xlsx` with password **`121`**, and start verifying.

## Local Development
```bash
npm install
cp .env.example .env   # Add your MONGODB_URI
npm start              # Runs at http://localhost:5000
```
# Replace with your MongoDB Atlas connection string (URN/URI)
MONGODB_URI=mongodb+srv://grihasajjwa14:G24589c6@<cluster-url>/subcentre_delivery_db?retryWrites=true&w=majority
LOCK_PASSWORD=121
