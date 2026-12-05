export async function POST() {
  return Response.json({
    success: false,
    error: "legacy_scan_acceptance_route_gone",
    message: "Use /api/scan/workflow for authenticated Scan generation.",
    replacement: "/api/scan/workflow",
  }, { status: 410 });
}
