import { Badge } from "@/components/ui/shared";
import type { SignupMethod } from "@/lib/api";

const METHOD_LABELS: Record<SignupMethod, string> = {
  email: "Email",
  google: "Google",
  github: "GitHub",
};

export function methodLabel(method: SignupMethod | undefined): string {
  return METHOD_LABELS[method ?? "email"];
}

/**
 * Where an account stands, in plain words: disabled or deleted first, then
 * whether the address is confirmed and whether it has ever sent data.
 */
export function AccountStatus({
  isActive,
  isDeleted,
  emailVerified,
  hasData,
  isAdmin,
}: {
  isActive: boolean;
  isDeleted?: boolean;
  emailVerified: boolean;
  hasData?: boolean;
  isAdmin?: boolean;
}) {
  if (isDeleted) return <Badge variant="danger">Deleted</Badge>;
  const nothingToFlag = isActive && emailVerified && hasData === undefined;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {isAdmin && <Badge variant="warning">Admin</Badge>}
      {!isActive && <Badge variant="danger">Disabled</Badge>}
      {!emailVerified && <Badge>Unconfirmed</Badge>}
      {hasData === true && <Badge variant="success">Sending data</Badge>}
      {hasData === false && isActive && emailVerified && (
        <Badge>No data yet</Badge>
      )}
      {nothingToFlag && !isAdmin && <Badge variant="success">Active</Badge>}
    </span>
  );
}
