import PublicFooter from "@/app/components/marketing/PublicFooter";
import PublicHeader from "@/app/components/marketing/PublicHeader";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <div className="marketing-surface min-h-screen bg-[#08090d] text-white"><PublicHeader /><main>{children}</main><PublicFooter /></div>;
}
