import { describe, it, expect } from 'vitest';
import { recordToApartmentUnit } from '@/lib/apartmentStore';
import type { ApartmentRecord } from '@/lib/db/schema';

describe('Apartment resident & handover mapping (BQL Apartment Management)', () => {
  it('maps owner, handoverProtocol, and DB family members onto occupied ApartmentUnit', () => {
    const rec: ApartmentRecord = {
      id: 'apt-bs-07-ch-06',
      apt_code: 'CH-06',
      block_id: 880,
      tower_code: 'BS-07',
      floor_number: 30,
      wing: 'SOUTH',
      apt_type: '1PN',
      type_label: '1PN View Hồ Bơi',
      wall_area: 45.5,
      clear_area: 42.0,
      bedrooms: 1,
      bathrooms: 1,
      balcony_direction: 'Đông Nam',
      main_door_direction: 'Tây Bắc',
      price_billion: 2.65,
      price_vnd: 2_650_000_000,
      status: 'OCCUPIED',
      owner_id: 'user-owner-1',
      handover_date: '2026-09-21',
      handover_protocol: 'BBBG-TROPICAL-CH06-20260921',
      owner: {
        id: 'user-owner-1',
        name: 'NGUYỄN HỮU LỰC',
        phone: '0364967082',
        email: 'huuluc04@gmail.com',
        cccd: '067204000961',
        dob: '2004-01-01',
        pob: 'TP. Hồ Chí Minh',
        handoverDate: '2026-09-21',
        eKycApproved: true,
      },
      members: [
        {
          id: 'mem-1',
          fullName: 'Nguyễn Hữu Nhựt',
          role: 'Tenant',
          relationship: 'Em trai',
          phone: '0917795211',
          faceStatus: 'Đã Kích Hoạt FaceID',
        },
      ],
    };

    const unit = recordToApartmentUnit(rec);
    expect(unit.owner).toBeDefined();
    expect(unit.owner?.name).toBe('NGUYỄN HỮU LỰC');
    expect(unit.owner?.phone).toBe('0364967082');
    expect(unit.owner?.email).toBe('huuluc04@gmail.com');
    expect(unit.owner?.cccd).toBe('067204000961');
    expect(unit.owner?.handoverDate).toBe('2026-09-21');
    expect(unit.handoverProtocol?.protocolCode).toBe('BBBG-TROPICAL-CH06-20260921');
    expect(unit.members?.length).toBeGreaterThanOrEqual(1);
    expect(unit.members?.[0].fullName).toBe('Nguyễn Hữu Nhựt');
    expect(unit.membersCount).toBe(2);
  });

  it('keeps owner and handoverProtocol undefined for vacant units', () => {
    const rec: ApartmentRecord = {
      id: 'apt-bs-07-ch-02',
      apt_code: 'CH-02',
      block_id: 880,
      tower_code: 'BS-07',
      floor_number: 30,
      wing: 'NORTH',
      apt_type: '1PN',
      type_label: '1PN Tiêu Chuẩn',
      wall_area: 41.0,
      clear_area: 38.2,
      bedrooms: 1,
      bathrooms: 1,
      balcony_direction: 'Đông Bắc',
      main_door_direction: 'Tây Nam',
      price_billion: 2.8,
      price_vnd: 2_800_000_000,
      status: 'VACANT',
      owner_id: null,
      owner: null,
      members: [],
    };

    const unit = recordToApartmentUnit(rec);
    expect(unit.owner).toBeUndefined();
    expect(unit.handoverProtocol).toBeUndefined();
    expect(unit.membersCount).toBe(0);
  });
});
