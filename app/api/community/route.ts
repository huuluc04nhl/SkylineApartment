import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import {
  listCommunityPostsDb,
  createCommunityPostDb,
  incrementCommunityPostLikesDb,
  deleteCommunityPostDb,
} from '@/lib/server/communityVotingDb';
import { supabaseAdmin } from '@/lib/supabase/admin';

const TOXIC_KEYWORDS = ['lừa đảo', 'đập phá', 'chửi', 'cứt', 'đụ', 'địt', 'chó đẻ', 'bố láo'];

const CATEGORY_TO_DB: Record<string, string> = {
  ANNOUNCEMENT: 'Thông báo',
  VOTING: 'Biểu quyết',
  MARKETPLACE: 'Rao vặt',
  DISCUSSION: 'Cộng đồng',
};

export async function GET() {
  try {
    const guard = await requireAuth();
    if (!guard.ok) return guard.response;

    const posts = await listCommunityPostsDb();
    return NextResponse.json({ success: true, posts });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi tải bài viết cộng đồng.' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const guard = await requireAuth();
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const title = String(body.title || '').trim();
    const content = String(body.content || '').trim();
    if (!title || !content) {
      return NextResponse.json(
        { success: false, message: 'Tiêu đề và nội dung bài viết không được để trống.' },
        { status: 400 }
      );
    }

    const rawCat = String(body.category || 'DISCUSSION').trim();
    const category = CATEGORY_TO_DB[rawCat] || rawCat || 'Cộng đồng';
    if (category === 'Thông báo' && guard.session.role !== 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'Chỉ Ban Quản Lý mới được đăng bài trong mục Thông báo chính thức.' },
        { status: 403 }
      );
    }

    const combinedLower = `${title} ${content}`.toLowerCase();
    const hasToxic = TOXIC_KEYWORDS.some((w) => combinedLower.includes(w));
    if (hasToxic) {
      return NextResponse.json(
        { success: false, message: 'Nội dung bài viết vi phạm quy tắc văn minh cộng đồng.' },
        { status: 400 }
      );
    }

    const post = await createCommunityPostDb({
      id: body.id || `post-${Date.now()}`,
      author_name: guard.session.profile.fullname || guard.session.profile.full_name || 'Cư dân Skyline',
      author_role: guard.session.role,
      apt_code: guard.session.apartment_code || null,
      avatar_url: guard.session.profile.avatar_url || null,
      title,
      content,
      category,
      ai_moderation: 'Clean',
      ai_sentiment: typeof body.aiSentiment === 'number' ? Math.max(-1, Math.min(1, body.aiSentiment)) : 0.5,
      tags: Array.isArray(body.tags) ? body.tags.slice(0, 8).map((t: unknown) => String(t).slice(0, 40)) : [],
      likes: 0,
      comments_count: 0,
      is_pinned: guard.session.role === 'ADMIN' ? Boolean(body.isPinned) : false,
    });

    return NextResponse.json({ success: true, post }, { status: 201 });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi đăng bài viết cộng đồng.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const guard = await requireAuth();
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, message: 'Thiếu id bài viết.' }, { status: 400 });
    }

    const delta = body.delta === -1 ? -1 : 1;
    const post = await incrementCommunityPostLikesDb(id, delta);
    if (!post) {
      return NextResponse.json({ success: false, message: 'Không tìm thấy bài viết.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, post });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi cập nhật bài viết.' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const guard = await requireAuth();
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(req.url);
    let id = (searchParams.get('id') || '').trim();
    if (!id) {
      const body = await req.json().catch(() => ({}));
      id = String(body.id || '').trim();
    }
    if (!id) {
      return NextResponse.json({ success: false, message: 'Thiếu id bài viết cần xóa.' }, { status: 400 });
    }

    if (guard.session.role !== 'ADMIN') {
      const { data: existing } = await supabaseAdmin
        .from('community_posts')
        .select('id, apt_code, author_name')
        .eq('id', id)
        .maybeSingle();
      if (!existing) {
        return NextResponse.json({ success: false, message: 'Không tìm thấy bài viết.' }, { status: 404 });
      }
      const myApt = (guard.session.apartment_code || '').trim().toUpperCase();
      const postApt = (existing.apt_code || '').trim().toUpperCase();
      if (!myApt || myApt !== postApt) {
        return NextResponse.json(
          { success: false, message: 'Bạn chỉ được xóa bài viết của căn hộ mình.' },
          { status: 403 }
        );
      }
    }

    const deleted = await deleteCommunityPostDb(id);
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Không tìm thấy bài viết.' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi xóa bài viết.' },
      { status: 500 }
    );
  }
}
