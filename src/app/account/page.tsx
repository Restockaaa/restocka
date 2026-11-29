"use client";

import { BadgeCheck, ChevronRight, Clock3, LogOut } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HOME_FOR, useStore } from "@/components/store-provider";
import { PageHeader } from "@/components/ui";
import type { Role } from "@/lib/types";

const ROLE_LABEL: Record<Role, string> = { seller: "Seller", buyer: "Buyer", farm: "Farm / compost", admin: "ReStocka team" };
const TYPE_LABEL: Record<string, string> = { bakery: "Bakery", market_trader: "Market trader", restaurant: "Restaurant / food vendor", supermarket: "Supermarket / shop", household: "Household", vendor: "Food vendor", pig_farm: "Pig farm", poultry_farm: "Poultry farm", fish_farm: "Fish farm", compost: "Compost / black soldier fly", food_bank: "Food bank" };

export default function AccountPage() {
  const router = useRouter();
  const { me, logout, toast } = useStore();
  if (!me) return null;
  const org = me.supplier ?? me.buyer;
  const orgName = org?.name.split(" · ")[0];
  const insightsHref = me.role === "seller" || me.role === "admin" ? "/insights" : "/impact";

  const rows: [string, string | undefined][] = [
    ["Name", me.name],
    ["Phone", me.phone],
    ["Account type", ROLE_LABEL[me.role]],
    [me.role === "farm" ? "Farm" : "Business", me.role === "buyer" ? undefined : orgName],
    ["Type", me.supplier ? TYPE_LABEL[me.supplier.type] : me.buyer && me.role === "farm" ? TYPE_LABEL[me.buyer.kind] : undefined],
    ["Area", org?.zone ? `${org.zone}, Lagos` : undefined],
    ["Member since", new Date(me.createdAt).toLocaleDateString("en-NG", { month: "long", year: "numeric" })],
  ];

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <PageHeader eyebrow="Account" title={`Hi, ${me.name.split(" ")[0]}`} />

      <div className="card p-5 flex items-center gap-4">
        <span className="size-14 rounded-full bg-leaf text-white grid place-items-center text-xl font-semibold shrink-0">{me.name.charAt(0).toUpperCase()}</span>
        <div className="min-w-0">
          <div className="font-medium text-lg leading-tight truncate">{orgName ?? me.name}</div>
          <div className="text-sm text-muted">{ROLE_LABEL[me.role]}</div>
        </div>
      </div>

      {me.supplier && (
        <div className={`rounded-2xl p-4 flex gap-3 ${me.supplier.verified ? "bg-leaf-soft" : "bg-amber-soft"}`}>
          {me.supplier.verified ? <BadgeCheck className="text-leaf shrink-0" size={20} /> : <Clock3 className="text-[#8a5a12] shrink-0" size={20} />}
          <div className="text-sm">
            <div className="font-medium">{me.supplier.verified ? "Verified seller" : "Verification pending"}</div>
            <p className="text-muted mt-0.5">
              {me.supplier.verified
                ? "Buyers see a verified badge on your listings."
                : "You can list food now. To get the verified badge, our field team checks your CAC number or a letter from your market association. Verified sellers sell faster."}
            </p>
          </div>
        </div>
      )}

      <dl className="card divide-y divide-line">
        {rows
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 px-5 py-3 text-sm">
              <dt className="text-muted">{k}</dt>
              <dd className="text-right font-medium min-w-0 truncate">{v}</dd>
            </div>
          ))}
      </dl>

      <div className="card divide-y divide-line">
        <Link href={HOME_FOR[me.role]} className="flex items-center justify-between px-5 py-3.5 text-sm hover:bg-cream rounded-t-2xl">
          {me.role === "seller" ? "List today's surplus" : me.role === "farm" ? "See offers" : me.role === "buyer" ? "Find deals" : "Pilot dashboard"}
          <ChevronRight size={16} className="text-muted" />
        </Link>
        {me.role !== "admin" && (
          <Link href={insightsHref} className="flex items-center justify-between px-5 py-3.5 text-sm hover:bg-cream rounded-b-2xl">
            {me.role === "seller" ? "My insights" : me.role === "farm" ? "My savings" : "My impact"}
            <ChevronRight size={16} className="text-muted" />
          </Link>
        )}
      </div>

      <button
        onClick={async () => {
          await logout();
          toast("You're logged out.", "info");
          router.replace("/");
        }}
        className="btn w-full !py-3 !rounded-full border border-line bg-paper text-tomato hover:bg-tomato-soft"
      >
        <LogOut size={16} /> Log out
      </button>
    </div>
  );
}
