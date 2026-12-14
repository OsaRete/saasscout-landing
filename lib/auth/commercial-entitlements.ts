type AdmissionAllowance = {
  limit: number | null;
  used: number;
  remaining: number | null;
};

export type CommercialCapabilities = {
  isOwnerAdministrator: boolean;
  unlimitedScans: boolean;
  entitlement: {
    plan: "free" | "starter" | "pro";
    discovery: AdmissionAllowance;
    scan: AdmissionAllowance;
  };
};

export async function loadCommercialCapabilities(accessToken: string): Promise<CommercialCapabilities | null> {
  try {
    const response = await fetch("/api/user/capabilities", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) return null;
    const { capabilities } = await response.json();
    return capabilities?.entitlement ? capabilities : null;
  } catch {
    return null;
  }
}
