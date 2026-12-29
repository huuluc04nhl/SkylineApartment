import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { formatToIsoDate } from '@/lib/validationUtils';
import {
  listApartmentsDb,
  getApartmentByCodeDb,
  createApartmentDb,
  updateApartmentDb,
  deleteApartmentDb,
} from '@/lib/server/apartmentDb';

const BLOCK_ID_MAP: Record<string, number> = {
  'BS-07': 880,
  'BS-08': 883,
  'BS-09': 886,
  'BS-10': 889,
};

const REVERSE_BLOCK_ID_MAP: Record<number, string> = {
  880: 'BS-07',
  883: 'BS-08',
  886: 'BS-09',
  889: 'BS-10',
};

function resolveCanonicalTowerCode(body: Record<string, unknown>): string {
  const rawTower = String(body.tower_code || body.tower || '').trim().toUpperCase();
  if (BLOCK_ID_MAP[rawTower]) return rawTower;
  if (!rawTower || rawTower === 'A' || rawTower === 'B') {
    const towerName = String(body.towerName || body.tower_name || '').toUpperCase();
    const match = towerName.match(/BS-(07|08|09|10)/);
    if (match) return `BS-${match[1]}`;
    const byBlockId = REVERSE_BLOCK_ID_MAP[Number(body.block_id)];
    if (byBlockId) return byBlockId;
    return 'BS-07';
  }
  return rawTower;
}

export async function GET(req: Request) {
  try {
    const guard = await requireAuth();
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(req.url);
    const block = searchParams.get('block') || undefined;
    const allApartments = await listApartmentsDb(block);

    const role = guard.session.role;
    if (role === 'OWNER' || role === 'TENANT') {
      const myApt = (guard.session.apartment_code || '').trim().toUpperCase();
      const ownOnly = myApt
        ? allApartments.filter((a) => a.apt_code.trim().toUpperCase() === myApt)
        : [];
      return NextResponse.json({ success: true, apartments: ownOnly });
    }

    if (role !== 'ADMIN') {
      const sanitized = allApartments.map((a) => ({
        ...a,
        vehicles: [],
        handover_protocol: null,
        members: [],
        owner: a.owner ? { name: a.owner.name } : null,
      }));
      return NextResponse.json({ success: true, apartments: sanitized });
    }

    return NextResponse.json({ success: true, apartments: allApartments });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi tải danh sách căn hộ.' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN']);
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const aptCode = String(body.apt_code || body.code || '').trim().toUpperCase();
    const towerCode = resolveCanonicalTowerCode(body);
    const floorNumber = Number(body.floor_number ?? body.floor ?? 0);
    const aptType = String(body.apt_type || body.type || '1PN').trim();

    if (!aptCode || !/^[A-Z0-9-]{2,20}$/.test(aptCode)) {
      return NextResponse.json(
        { success: false, message: 'Mã căn hộ không hợp lệ (chỉ gồm chữ cái, chữ số và dấu gạch ngang, 2–20 ký tự).' },
        { status: 400 }
      );
    }
    if (!BLOCK_ID_MAP[towerCode]) {
      return NextResponse.json(
        { success: false, message: `Mã tòa nhà "${towerCode}" không hợp lệ (chỉ chấp nhận BS-07, BS-08, BS-09, BS-10).` },
        { status: 400 }
      );
    }
    if (!Number.isFinite(floorNumber) || floorNumber < 1 || floorNumber > 45) {
      return NextResponse.json(
        { success: false, message: 'Số tầng căn hộ phải nằm trong khoảng từ 1 đến 45.' },
        { status: 400 }
      );
    }

    const existing = await getApartmentByCodeDb(aptCode);
    if (existing) {
      return NextResponse.json(
        { success: false, message: `Căn hộ ${aptCode} đã tồn tại.` },
        { status: 409 }
      );
    }

    const blockId = Number(body.block_id) || BLOCK_ID_MAP[towerCode] || 880;
    const clearArea = Number(body.clear_area ?? body.area ?? 45);
    const wallArea = Number(body.wall_area ?? body.wallArea ?? clearArea);
    const priceBillion = Number(body.price_billion ?? body.priceBillion ?? 3.0);
    const bedrooms = Number(body.bedrooms ?? 1);
    const bathrooms = Number(body.bathrooms ?? 1);
    const aptStatus = String(body.status || 'VACANT').toUpperCase();
    const ALLOWED_APT_STATUS = new Set(['OCCUPIED', 'VACANT', 'MAINTENANCE', 'HANDOVER_PENDING']);

    if (!Number.isFinite(clearArea) || clearArea < 15 || clearArea > 500) {
      return NextResponse.json({ success: false, message: 'Diện tích thông thủy căn hộ phải từ 15 đến 500 m².' }, { status: 400 });
    }
    if (!Number.isFinite(wallArea) || wallArea < clearArea || wallArea > 600) {
      return NextResponse.json({ success: false, message: 'Diện tích tim tường phải lớn hơn hoặc bằng diện tích thông thủy (tối đa 600 m²).' }, { status: 400 });
    }
    if (!Number.isFinite(priceBillion) || priceBillion <= 0 || priceBillion > 200) {
      return NextResponse.json({ success: false, message: 'Giá trị căn hộ phải lớn hơn 0 và không vượt quá 200 tỷ.' }, { status: 400 });
    }
    if (!Number.isFinite(bedrooms) || bedrooms < 0 || bedrooms > 10 || !Number.isFinite(bathrooms) || bathrooms < 1 || bathrooms > 10) {
      return NextResponse.json({ success: false, message: 'Số phòng ngủ (0–10) hoặc phòng tắm (1–10) không hợp lệ.' }, { status: 400 });
    }
    if (!ALLOWED_APT_STATUS.has(aptStatus)) {
      return NextResponse.json({ success: false, message: 'Trạng thái căn hộ không hợp lệ.' }, { status: 400 });
    }

    const apartment = await createApartmentDb({
      id: body.id || `apt-${towerCode.toLowerCase()}-${aptCode.toLowerCase()}`,
      apt_code: aptCode,
      block_id: blockId,
      tower_code: towerCode,
      floor_number: Math.floor(floorNumber),
      wing: String(body.wing || 'NORTH').toUpperCase(),
      apt_type: aptType,
      type_label: String(body.type_label || body.typeLabel || aptType),
      wall_area: wallArea,
      clear_area: clearArea,
      bedrooms: Math.floor(bedrooms),
      bathrooms: Math.floor(bathrooms),
      balcony_direction: body.balcony_direction || body.direction || 'Đông Nam',
      main_door_direction: body.main_door_direction || body.mainDoorDirection || 'Tây Bắc',
      price_billion: priceBillion,
      price_vnd: Number(body.price_vnd ?? body.priceVnd ?? priceBillion * 1_000_000_000),
      status: aptStatus,
      owner_id: body.owner_id ?? null,
      handover_date: formatToIsoDate(body.handover_date || body.handoverDate, null),
      handover_protocol: body.handover_protocol || null,
      description: body.description || null,
      vehicles: Array.isArray(body.vehicles) ? body.vehicles : [],
    });

    return NextResponse.json({ success: true, apartment }, { status: 201 });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi tạo căn hộ mới.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN']);
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const aptCode = String(body.apt_code || body.code || '').trim().toUpperCase();
    if (!aptCode) {
      return NextResponse.json(
        { success: false, message: 'Thiếu mã căn hộ cần cập nhật.' },
        { status: 400 }
      );
    }

    const ALLOWED_APT_STATUS = new Set(['OCCUPIED', 'VACANT', 'MAINTENANCE', 'HANDOVER_PENDING']);
    const patch: Record<string, unknown> = {};
    if (body.status !== undefined) {
      const nextSt = String(body.status).trim().toUpperCase();
      if (!ALLOWED_APT_STATUS.has(nextSt)) {
        return NextResponse.json({ success: false, message: 'Trạng thái căn hộ không hợp lệ.' }, { status: 400 });
      }
      patch.status = nextSt;
    }
    if (body.price_billion !== undefined || body.priceBillion !== undefined) {
      const pb = Number(body.price_billion ?? body.priceBillion);
      if (!Number.isFinite(pb) || pb <= 0 || pb > 200) {
        return NextResponse.json({ success: false, message: 'Giá trị căn hộ phải từ > 0 đến 200 tỷ.' }, { status: 400 });
      }
      patch.price_billion = pb;
    }
    if (body.price_vnd !== undefined || body.priceVnd !== undefined) {
      const pv = Number(body.price_vnd ?? body.priceVnd);
      if (!Number.isFinite(pv) || pv < 0) {
        return NextResponse.json({ success: false, message: 'Giá trị VNĐ không được âm.' }, { status: 400 });
      }
      patch.price_vnd = pv;
    }
    if (body.clear_area !== undefined || body.area !== undefined) {
      const ca = Number(body.clear_area ?? body.area);
      if (!Number.isFinite(ca) || ca < 15 || ca > 500) {
        return NextResponse.json({ success: false, message: 'Diện tích thông thủy phải từ 15 đến 500 m².' }, { status: 400 });
      }
      patch.clear_area = ca;
    }
    if (body.wall_area !== undefined || body.wallArea !== undefined) {
      const wa = Number(body.wall_area ?? body.wallArea);
      if (!Number.isFinite(wa) || wa < 15 || wa > 600) {
        return NextResponse.json({ success: false, message: 'Diện tích tim tường phải từ 15 đến 600 m².' }, { status: 400 });
      }
      patch.wall_area = wa;
    }
    if (body.description !== undefined) patch.description = body.description;
    if (body.handover_date !== undefined || body.handoverDate !== undefined) {
      const rawHandoverDate = body.handover_date ?? body.handoverDate;
      patch.handover_date = rawHandoverDate ? formatToIsoDate(String(rawHandoverDate), null) : null;
    }
    if (body.handover_protocol !== undefined) patch.handover_protocol = body.handover_protocol;
    if (body.owner_id !== undefined) patch.owner_id = body.owner_id;
    if (Array.isArray(body.vehicles)) patch.vehicles = body.vehicles;

    const apartment = await updateApartmentDb(aptCode, patch);
    if (!apartment) {
      return NextResponse.json(
        { success: false, message: `Không tìm thấy căn hộ ${aptCode}.` },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true, apartment });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi cập nhật căn hộ.' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN']);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(req.url);
    let aptCode = (searchParams.get('code') || '').trim().toUpperCase();
    if (!aptCode) {
      const body = await req.json().catch(() => ({}));
      aptCode = String(body.apt_code || body.code || '').trim().toUpperCase();
    }

    if (!aptCode) {
      return NextResponse.json(
        { success: false, message: 'Thiếu mã căn hộ cần xóa.' },
        { status: 400 }
      );
    }

    const existingApt = await getApartmentByCodeDb(aptCode);
    if (!existingApt) {
      return NextResponse.json(
        { success: false, message: `Không tìm thấy căn hộ ${aptCode}.` },
        { status: 404 }
      );
    }
    if (String(existingApt.status || '').toUpperCase() === 'OCCUPIED' || existingApt.owner_id) {
      return NextResponse.json(
        {
          success: false,
          message: `Không thể xóa căn hộ ${aptCode} đang có cư dân sinh sống (OCCUPIED). Vui lòng hoàn tất thu hồi bàn giao trước khi xóa.`,
        },
        { status: 409 }
      );
    }

    const deleted = await deleteApartmentDb(aptCode);
    if (!deleted) {
      return NextResponse.json(
        { success: false, message: `Không tìm thấy căn hộ ${aptCode}.` },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi xóa căn hộ.' },
      { status: 500 }
    );
  }
}
