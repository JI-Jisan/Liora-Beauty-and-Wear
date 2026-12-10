import { NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

export async function middleware(req) {
  const path = req.nextUrl.pathname;
  const method = req.method;

  // ১. শুধুমাত্র API রাউটগুলোর জন্য এই গার্ড কাজ করবে
  if (path.startsWith('/api/')) {
    
    // ২. Login, Google Login, Order Track এবং Customer Checkout API গুলোকে সবার জন্য উন্মুক্ত রাখতে হবে
    if (
      path.startsWith('/api/admin/login') ||
      path.startsWith('/api/admin/google-login') ||
      path.startsWith('/api/auth/') ||
      path.startsWith('/api/user/') ||
      path.startsWith('/api/my-orders') ||
      path.includes('/api/orders/track') ||
      path.startsWith('/api/orders/view') ||
      path.startsWith('/api/marketing/') ||
      path.startsWith('/api/wholesale/apply') ||
      path.startsWith('/api/reseller/wallet') ||
      path.startsWith('/api/quotations') ||
      path.startsWith('/api/visual-search') ||
      path.startsWith('/api/skinora') ||
      path.startsWith('/api/orpita') ||
      path.startsWith('/api/courier/') ||
      (method === 'POST' && /^\/api\/orders\/?$/.test(path))
    ) {
      return NextResponse.next();
    }

    // ৩. সাধারণ কাস্টমারদের প্রোডাক্ট ও ক্যাটাগরি দেখার (GET) পারমিশন আছে
    if (method === 'GET') {
      return NextResponse.next();
    }

    // ৪. POST, PUT, DELETE রিকোয়েস্টের ক্ষেত্রে কড়া চেকিং
    const authHeader = req.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { message: 'Unauthorized! No Admin Token Found.' }, 
        { status: 401 }
      );
    }

    const token = authHeader.split(' ')[1];
    // আপনার .env ফাইলে থাকা সিক্রেট কি, না থাকলে ডিফল্ট কি
    const secret = new TextEncoder().encode(
      process.env.JWT_SECRET || "myverysecurejwtsecret123"
    );

    try {
      // ৫. টোকেনটি আসল কি না তা চেক করা হচ্ছে
      await jwtVerify(token, secret);
      return NextResponse.next();
    } catch (err) {
      console.log('JWT FAIL:', err.name, err.message, 'secret?', !!process.env.JWT_SECRET);
      return NextResponse.json({ message: err.name }, { status: 401 });
    }
  }

  return NextResponse.next();
}

// কোন কোন লিংকের জন্য এই ফাইল কাজ করবে, তার কনফিগারেশন
export const config = {
  matcher: ['/api/:path*'],
};
