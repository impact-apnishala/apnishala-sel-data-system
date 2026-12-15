import type { Metadata } from "next";
import "./globals.css";
import "./student-manager-filters.css";

export const metadata: Metadata = {
  title: "Apni Shala SEL Data System",
  description: "Programme delivery, engagement and SEL assessment data.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
