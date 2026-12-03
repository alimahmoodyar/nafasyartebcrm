import {
  requireAccess,
  checkOrigin,
  accessResponse,
} from '@/lib/authorization';
import { boundedBody } from '@/lib/firmware-storage';
import { fleetRead, fleetApply } from '@/lib/company-fleet';
const headers = { 'Cache-Control': 'private, no-store' };
export async function GET(req: Request) {
  try {
    return Response.json(
      await fleetRead(await requireAccess(), new URL(req.url).searchParams),
      { headers },
    );
  } catch (e) {
    return (
      accessResponse(e) ||
      Response.json(
        { error: 'دریافت اطلاعات خودرو انجام نشد.' },
        { status: 503, headers },
      )
    );
  }
}
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    const u = await requireAccess();
    const b = JSON.parse(
      new TextDecoder().decode(await boundedBody(req, 300000)),
    );
    return Response.json(await fleetApply(u, b), { headers });
  } catch (e) {
    return (
      accessResponse(e) ||
      Response.json(
        {
          error:
            'ثبت انجام نشد. وضعیت خودرو یا تکراری بودن اطلاعات را بررسی کنید.',
        },
        { status: 409, headers },
      )
    );
  }
}
