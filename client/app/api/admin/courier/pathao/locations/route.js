import { NextResponse } from "next/server";
import { getAdminFromRequest } from "@/lib/adminGuard";
import { getPathaoCities, getPathaoZones, getPathaoStores } from "@/lib/pathao";

export const runtime = "nodejs";

export async function GET(req) {
  const admin = getAdminFromRequest(req);
  if (!admin) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const cityId = searchParams.get("cityId");

    if (cityId) {
      const zones = await getPathaoZones(Number(cityId));
      return NextResponse.json(
        { success: true, zones },
        { headers: { "Cache-Control": "public, s-maxage=86400" } }
      );
    }

    const [cities, stores] = await Promise.all([getPathaoCities(), getPathaoStores()]);
    return NextResponse.json(
      { success: true, cities, stores },
      { headers: { "Cache-Control": "public, s-maxage=3600" } }
    );
  } catch (err) {
    console.error("Pathao locations error:", err);
    return NextResponse.json(
      { success: false, message: err.message },
      { status: 500 }
    );
  }
}
