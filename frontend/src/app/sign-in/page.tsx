import type { Metadata } from "next";
import SignInPath from "@/components/SignInPath";
import { safeNext } from "@/lib/signIn";

export const metadata: Metadata = { title: "Sign in to VaultFlow.ai" };

export default function SignInPage({ searchParams }: { searchParams: { next?: string | string[] } }) {
  return <SignInPath next={safeNext(searchParams.next)} />;
}
