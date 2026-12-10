import { connectToDatabase } from "@/lib/db";
import { Product } from "@/lib/models";

export async function generateMetadata({ params }) {
  const { id } = await params;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://www.liorabeautyandwear.com";

  try {
    if (!id || !/^[0-9a-fA-F]{24}$/.test(id)) {
      return { title: "Product Details | LIORA Beauty & Wear" };
    }

    await connectToDatabase();
    const product = await Product.findById(id)
      .select("name offerPrice image description")
      .lean();

    if (!product) {
      return { title: "Product Not Found | LIORA Beauty & Wear" };
    }

    const productImageUrl = product.image
      ? product.image.startsWith("http")
        ? product.image
        : `${siteUrl}${product.image}`
      : `${siteUrl}/liora-logo.svg`;

    const shortDesc = product.description
      ? product.description.substring(0, 120) + "..."
      : `Order ${product.name} today at the best price!`;

    return {
      title: `${product.name} | LIORA`,
      description: shortDesc,
      openGraph: {
        title: `${product.name} - ৳${product.offerPrice}`,
        description: shortDesc,
        url: `${siteUrl}/products/${id}`,
        siteName: "LIORA Beauty & Wear",
        images: [
          {
            url: productImageUrl,
            width: 1200,
            height: 630,
            alt: product.name,
          },
        ],
        locale: "en_US",
        type: "website",
      },
    };
  } catch {
    return {
      title: "LIORA Beauty & Wear",
    };
  }
}

export default function ProductLayout({ children }) {
  return <>{children}</>;
}
