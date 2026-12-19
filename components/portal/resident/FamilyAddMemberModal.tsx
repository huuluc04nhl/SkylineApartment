'use client';
import { getInitialsAvatar } from '@/lib/avatarHelper';

import React, { useState, useEffect, useRef } from 'react';
import { 
  Users, 
  UserPlus, 
  Trash2, 
  ShieldCheck, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw, 
  X, 
  CreditCard, 
  Car, 
  Phone, 
  ScanFace, 
  User, 
  Sparkles, 
  Lock,
  Search,
  Check,
  CheckCircle,
  Clock,
  Camera,
  Upload,
  Calendar,
  MapPin,
  FileText,
  Eye,
  XCircle,
  AlertTriangle,
  RotateCcw,
  Scan,
  Edit2,
  ZoomIn,
  Info,
  Mail,
  Crown,
  Filter
} from 'lucide-react';
import { User as UserType } from '@/lib/dataStore';
import { 
  skylineGetFamilyMembers, 
  skylineAddFamilyMember, 
  skylineUpdateFamilyMember,
  skylineRemoveFamilyMember, 
  skylineSearchFamilyAccount,
  skylineConfirmFamilyFaceIdByOwner 
} from '@/lib/skylineApiClient';
import { 
  getEkycForUser, 
  submitEkycRequest, 
  EkycRequest 
} from '@/lib/ekycStore';
import { validateCccdCard, verifyFaceWithCccd } from '@/lib/ekycValidator';
import CccdOcrScannerModal from './CccdOcrScannerModal';
import { OcrCccdResult, formatToDateInput } from '@/lib/ocrParser';
import FaceEnrollModal from './FaceEnrollModal';
import { getEnrolledFaceProfile } from '@/lib/faceEnrollStore';
import { useLanguage } from '@/lib/languageContext';
import { toast } from '@/components/ui/Toast';
import { useAsyncResource } from '@/lib/hooks/useAsyncResource';
import { ResourceSkeleton, ResourceError, ResourceEmpty } from '@/components/ui/ResourceState';
import ConfirmDeleteModal from '@/components/portal/shared/ConfirmDeleteModal';
import { clearApartmentMembers } from '@/lib/userStore';
import { 
  cleanPhoneNumber, 
  isValidPhoneNumber, 
  getPhoneValidationError, 
  cleanCccdNumber, 
  isValidCccdNumber, 
  getCccdValidationError,
  getFullNameValidationError,
  cleanLicensePlate,
  getLicensePlateValidationError,
} from '@/lib/validationUtils';


import type { FamilyModalContext } from './familyMembersTypes';

export default function FamilyAddMemberModal({ ctx }: { ctx: FamilyModalContext }) {
  const { t, isEn, currentUser, aptCode, isOwner, getEnrolledFaceProfile, skylineConfirmFamilyFaceIdByOwner, members, setMembers, bqlAccounts, setBqlAccounts, isLoading, setIsLoading, showAddModal, setShowAddModal, modalMode, setModalMode, isSubmitting, setIsSubmitting, actionSuccess, setActionSuccess, actionError, setActionError, faceEnrollTarget, setfaceEnrollTarget, confirmTargetMember, setConfirmTargetMember, isConfirmingFace, setIsConfirmingFace, ownerData, setOwnerData, memberSearchTerm, setMemberSearchTerm, memberFilterStatus, setMemberFilterStatus, directFullName, setDirectFullName, directPhone, setDirectPhone, directIdCard, setDirectIdCard, directRelationship, setDirectRelationship, directLicensePlate, setDirectLicensePlate, selectedAccount, setSelectedAccount, newRelationship, setNewRelationship, newLicensePlate, setNewLicensePlate, searchQuery, setSearchQuery, isSearchingApi, setIsSearchingApi, searchResult, setSearchResult, searchResults, setSearchResults, searchNotFound, setSearchNotFound, preApprovedFilter, setPreApprovedFilter, newResidenceType, setNewResidenceType, newRelationshipProof, setNewRelationshipProof, newTemporaryResidenceStatus, setNewTemporaryResidenceStatus, directDob, setDirectDob, directGender, setDirectGender, directPob, setDirectPob, directResidenceType, setDirectResidenceType, directRelationshipProof, setDirectRelationshipProof, directTemporaryResidenceStatus, setDirectTemporaryResidenceStatus, directVehicleType, setDirectVehicleType, removeTargetMember, setRemoveTargetMember, isRemoving, setIsRemoving, isClearDataConfirmOpen, setIsClearDataConfirmOpen, selectedAnglePreview, setSelectedAnglePreview, showEkycModal, setShowEkycModal, ekycTargetMember, setEkycTargetMember, ekycFullName, setEkycFullName, ekycRelationship, setEkycRelationship, ekycPhone, setEkycPhone, ekycIdCard, setEkycIdCard, ekycDob, setEkycDob, ekycPob, setEkycPob, ekycIdDate, setEkycIdDate, ekycIdPlace, setEkycIdPlace, ekycLicensePlate, setEkycLicensePlate, ekycAvatarUrl, setEkycAvatarUrl, ekycFrontImage, setEkycFrontImage, ekycBackImage, setEkycBackImage, isSubmittingEkyc, setIsSubmittingEkyc, ekycModalError, setEkycModalError, isMemberOcrModalOpen, setIsMemberOcrModalOpen, isCameraActive, setIsCameraActive, ownerName, handleClearLocalData, executeClearLocalData, handleApplyMemberOcrData, videoRef, streamRef, fileInputFrontRef, fileInputBackRef, fileInputAvatarRef, getMemberEkyc, getMemberStatus, fetchMembers, startCamera, stopCamera, captureCamera, handleFileUpload, handleCccdUpload, handleOpenEkycModal, handleCloseEkycModal, handleSubmitMemberEkyc, handleSelectPreApproved, handleSearchApi, handleAddMember, handlePromptRemoveMember, handleConfirmRemoveMember, handleDirectAddMember, totalApproved, totalPendingOwner, totalPendingBql, totalVehicles, totalResidents, filteredMembers, familyResource } = ctx;
  return (
    <>
      {showAddModal && (
        <div 
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAddModal(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0A0E14]/85 backdrop-blur-sm animate-fadeIn"
        >
          <div className="bg-[#0D1117] border border-[#C5A880]/70 max-w-2xl w-full p-4 sm:p-5 text-white space-y-3.5 shadow-2xl rounded-none max-h-[90vh] overflow-y-auto">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#222B35] pb-2.5">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-none bg-[#C5A880]/20 flex items-center justify-center text-[#C5A880]">
                  <UserPlus className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-serif font-bold text-white">
                    {t('Thêm Thành Viên')} • {t('Căn')} {aptCode}
                  </h3>
                  <p className="text-[11px] text-gray-400">
                    {t('Thêm thành viên vào danh sách căn hộ', 'Add member to apartment unit')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-gray-400 hover:text-white p-1 rounded-none hover:bg-[#161D26] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Error / Alert */}
            {actionError && (
              <div className="p-2.5 bg-rose-950/80 border border-rose-500 text-rose-200 text-xs flex items-center gap-2 rounded-none">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{actionError}</span>
              </div>
            )}

            {/* Tab Selector Mode (2 Tabs Tinh Gọn) */}
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#161B22] border border-[#222B35] rounded-none text-xs">
              <button
                type="button"
                onClick={() => {
                  setModalMode('PRE_APPROVED');
                  setSelectedAccount(null);
                  setActionError(null);
                }}
                className={`py-2 px-2 rounded-none font-semibold transition-all flex items-center justify-center gap-1.5 text-[11px] sm:text-xs cursor-pointer ${
                  modalMode !== 'DIRECT_INPUT'
                    ? 'bg-[#C5A880] text-[#0A0E14] shadow'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0" />
                <span className="truncate">{t('Chọn Tài Khoản Có Sẵn', 'Existing Account')} ({bqlAccounts.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setModalMode('DIRECT_INPUT');
                  setSelectedAccount(null);
                  setActionError(null);
                }}
                className={`py-2 px-2 rounded-none font-semibold transition-all flex items-center justify-center gap-1.5 text-[11px] sm:text-xs cursor-pointer ${
                  modalMode === 'DIRECT_INPUT'
                    ? 'bg-[#C5A880] text-[#0A0E14] shadow'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5 flex-shrink-0" />
                <span className="truncate">{t('Khai Báo Mới', 'Add New')}</span>
              </button>
            </div>

            {/* ------------------------------------------------------------- */}
            {/* ------------------------------------------------------------- */}
            {/* MODE 1: CHỌN TỪ DANH SÁCH TÀI KHOẢN KHẢ DỤNG                   */}
            {/* ------------------------------------------------------------- */}
            {modalMode !== 'DIRECT_INPUT' && (() => {
              const filteredBqlAccounts = bqlAccounts.filter((acc) => {
                if (!preApprovedFilter.trim()) return true;
                const q = preApprovedFilter.toLowerCase().trim();
                const qDigits = q.replace(/\D/g, '');
                return (
                  acc.fullName.toLowerCase().includes(q) ||
                  acc.phone.includes(qDigits || q) ||
                  (acc.idCard && acc.idCard.toLowerCase().includes(q)) ||
                  (acc.username && acc.username.toLowerCase().includes(q))
                );
              });

              return (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-gray-400">
                    <span>{t('Tài khoản người nhà đã đăng ký trong hệ thống:', 'Registered family accounts in system:')}</span>
                    <span className="text-[#C5A880] font-mono font-bold">
                      {filteredBqlAccounts.length} / {bqlAccounts.length} {t('tài khoản', 'accounts')}
                    </span>
                  </div>

                  {/* Quick filter search box */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={preApprovedFilter}
                      onChange={(e) => setPreApprovedFilter(e.target.value)}
                      placeholder={isEn ? 'Filter by name, phone or ID...' : 'Lọc nhanh theo họ tên, SĐT hoặc CCCD...'}
                      className="w-full bg-[#161B22] border border-[#2D3748] pl-9 pr-8 py-2 text-white text-xs font-mono rounded-none focus:border-[#C5A880] outline-none"
                    />
                    {preApprovedFilter && (
                      <button
                        type="button"
                        onClick={() => setPreApprovedFilter('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {filteredBqlAccounts.length === 0 ? (
                    <div className="p-5 bg-[#161D26] border border-[#222B35] rounded-none text-center text-xs text-gray-400 space-y-1.5">
                      <p>{t('Không tìm thấy tài khoản phù hợp với từ khóa', 'No accounts found matching keyword')} "{preApprovedFilter}".</p>
                      <button
                        type="button"
                        onClick={() => setPreApprovedFilter('')}
                        className="text-[#C5A880] hover:underline text-xs"
                      >
                        {t('Hiển thị lại tất cả tài khoản', 'Show all accounts')}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {filteredBqlAccounts.map((acc) => {
                        const isAlreadyInUnit = members.some(
                          (m) => m.id === acc.id || m.phone === acc.phone || m.username === acc.username
                        );
                        const isSelected = selectedAccount?.id === acc.id;

                        return (
                          <div
                            key={acc.id}
                            onClick={() => !isAlreadyInUnit && handleSelectPreApproved(acc)}
                            className={`p-2.5 rounded-none border transition-all flex items-center justify-between gap-3 ${
                              isAlreadyInUnit
                                ? 'bg-[#161D26]/40 border-gray-800 opacity-60 cursor-not-allowed'
                                : isSelected
                                ? 'bg-[#1C2533] border-[#C5A880] shadow cursor-pointer'
                                : 'bg-[#161D26] border-[#222B35] hover:border-[#C5A880]/60 cursor-pointer'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-9 h-9 min-w-[36px] min-h-[36px] rounded-none overflow-hidden border border-[#C5A880]/60 flex-shrink-0 bg-[#0D1117]">
                                <img loading="lazy" decoding="async"
                                  src={acc.avatarUrl || getInitialsAvatar('Skyline Resident')}
                                  alt={acc.fullName}
                                  onError={(e) => {
                                    e.currentTarget.src = getInitialsAvatar('Skyline Resident');
                                  }}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="space-y-0.5 min-w-0">
                                <div className="font-bold text-white text-xs flex items-center gap-1.5 flex-wrap">
                                  <span className="truncate">{acc.fullName}</span>
                                  {isAlreadyInUnit ? (
                                    <span className="text-[9px] px-1 py-0.5 bg-gray-800 text-gray-400 rounded-none flex-shrink-0">
                                      {t('Đang ở căn này', 'In this unit')}
                                    </span>
                                  ) : (
                                    <span className="text-[9px] px-1 py-0.5 bg-[#C5A880]/15 border border-[#C5A880]/30 text-[#C5A880] rounded-none flex-shrink-0 font-mono whitespace-nowrap">
                                      {t('Người Nhà', 'Family')}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-gray-400 flex items-center gap-2 font-mono flex-wrap">
                                  <span className="text-gray-300">{t('SĐT:', 'Phone:')} {acc.phone}</span>
                                  {acc.idCard && <span>• CCCD: {acc.idCard}</span>}
                                </div>
                              </div>
                            </div>

                            <div className="flex-shrink-0">
                              {isAlreadyInUnit ? (
                                <span className="text-[10px] text-gray-500 italic">{t('Đã có', 'Added')}</span>
                              ) : isSelected ? (
                                <span className="px-2.5 py-1 bg-[#C5A880] text-[#0D1117] text-[10px] font-bold rounded-none flex items-center gap-1">
                                  <Check className="w-3 h-3 stroke-[3]" /> {t('Đã chọn', 'Selected')}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="px-2.5 py-1 bg-[#141B24] hover:bg-[#C5A880] text-gray-300 hover:text-[#0D1117] border border-[#2D3748] hover:border-[#C5A880] text-[10px] font-semibold rounded-none transition-colors"
                                >
                                  {t('Chọn', 'Select')}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* ------------------------------------------------------------- */}
            {/* MODE 2: NHẬP TRỰC TIẾP THÔNG TIN NGƯỜI THÂN (5 TRƯỜNG CỐT LÕI)  */}
            {/* ------------------------------------------------------------- */}
            {modalMode === 'DIRECT_INPUT' && (
              <form onSubmit={handleDirectAddMember} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-gray-300 font-medium block mb-1">
                      {t('Họ và Tên', 'Full Name')} <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={directFullName}
                      onChange={(e) => setDirectFullName(e.target.value)}
                      placeholder={isEn ? 'Enter full name...' : 'Nhập họ và tên...'}
                      className={`w-full bg-[#161B22] border p-2 text-white rounded-none focus:border-[#C5A880] outline-none ${
                        directFullName.trim() && getFullNameValidationError(directFullName, isEn)
                          ? 'border-rose-500/80'
                          : 'border-[#2D3748]'
                      }`}
                    />
                    {directFullName.trim() && getFullNameValidationError(directFullName, isEn) && (
                      <span className="text-[10px] text-rose-400 mt-1 block">
                        {getFullNameValidationError(directFullName, isEn)}
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="text-gray-300 font-medium block mb-1">
                      {t('Số Điện Thoại (10 số)', 'Phone Number (10 digits)')} <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      maxLength={10}
                      value={directPhone}
                      onChange={(e) => setDirectPhone(cleanPhoneNumber(e.target.value))}
                      placeholder={isEn ? 'Enter 10-digit phone...' : 'Nhập 10 số điện thoại...'}
                      className={`w-full bg-[#161B22] border p-2 text-white font-mono rounded-none focus:border-[#C5A880] outline-none ${
                        directPhone && !isValidPhoneNumber(directPhone) ? 'border-rose-500/80' : 'border-[#2D3748]'
                      }`}
                    />
                    {directPhone && !isValidPhoneNumber(directPhone) && (
                      <span className="text-[10px] text-rose-400 font-mono mt-1 block">
                        {getPhoneValidationError(directPhone, isEn)}
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="text-gray-300 font-medium block mb-1">
                      {t('Mối Quan Hệ', 'Relationship')} <span className="text-rose-400">*</span>
                    </label>
                    <select
                      value={directRelationship}
                      onChange={(e) => setDirectRelationship(e.target.value)}
                      className="w-full bg-[#161B22] border border-[#2D3748] p-2 text-white rounded-none focus:border-[#C5A880] outline-none"
                    >
                      <option value="Vợ / Chồng">{t('Vợ / Chồng', 'Spouse')}</option>
                      <option value="Con">{t('Con', 'Child')}</option>
                      <option value="Bố / Mẹ">{t('Bố / Mẹ', 'Parents')}</option>
                      <option value="Anh / Chị / Em">{t('Anh / Chị / Em', 'Siblings')}</option>
                      <option value="Người thân khác">{t('Người thân khác', 'Other relative')}</option>
                      <option value="Người giúp việc / Bảo mẫu">{t('Người giúp việc / Bảo mẫu', 'Housekeeper / Nanny')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-gray-300 font-medium block mb-1">
                      {t('Số CCCD (tùy chọn)', 'ID Card (optional)')}
                    </label>
                    <input
                      type="text"
                      maxLength={12}
                      value={directIdCard}
                      onChange={(e) => setDirectIdCard(cleanCccdNumber(e.target.value))}
                      placeholder={isEn ? '12-digit ID...' : 'Nhập 12 số CCCD...'}
                      className={`w-full bg-[#161B22] border p-2 text-white font-mono rounded-none focus:border-[#C5A880] outline-none ${
                        directIdCard && !isValidCccdNumber(directIdCard) ? 'border-rose-500/80' : 'border-[#2D3748]'
                      }`}
                    />
                    {directIdCard && !isValidCccdNumber(directIdCard) && (
                      <span className="text-[10px] text-rose-400 font-mono mt-1 block">
                        {getCccdValidationError(directIdCard, isEn)}
                      </span>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-gray-300 font-medium block mb-1">{t('Biển Số Xe (tùy chọn):', 'License Plate (optional):')}</label>
                    <input
                      type="text"
                      maxLength={15}
                      value={directLicensePlate}
                      onChange={(e) => setDirectLicensePlate(cleanLicensePlate(e.target.value))}
                      placeholder="VD: 59P1-123.45"
                      className={`w-full bg-[#161B22] border p-2 text-white font-mono rounded-none focus:border-[#C5A880] outline-none uppercase ${
                        directLicensePlate && getLicensePlateValidationError(directLicensePlate, isEn)
                          ? 'border-rose-500/80'
                          : 'border-[#2D3748]'
                      }`}
                    />
                    {directLicensePlate && getLicensePlateValidationError(directLicensePlate, isEn) && (
                      <span className="text-[10px] text-rose-400 mt-1 block">
                        {getLicensePlateValidationError(directLicensePlate, isEn)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-2.5 bg-[#161D26] border border-[#C5A880]/30 text-[11px] text-[#C5A880] flex items-center gap-2">
                  <Crown className="w-4 h-4 flex-shrink-0 text-[#C5A880]" />
                  <span>{t('Chủ Hộ Bảo Lãnh:', 'Sponsoring Owner:')} <strong>{ownerName}</strong> (Căn {aptCode} - The Tropical BS-07)</span>
                </div>

                <div className="pt-3 flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5 sm:gap-3 border-t border-[#222B35]">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="w-full sm:w-auto px-4 py-2.5 bg-transparent hover:bg-gray-800 text-gray-300 text-xs font-semibold rounded-none cursor-pointer text-center"
                  >
                    {t('Hủy', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || !directFullName.trim() || !directPhone.trim()}
                    className="w-full sm:w-auto px-6 py-3 bg-[#C5A880] hover:bg-white text-[#0D1117] font-bold text-xs uppercase tracking-wider rounded-none shadow transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-95"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" /> {t('Đang Thêm...', 'Adding...')}
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4" /> {t('Thêm Thành Viên', 'Add Member')}
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* ------------------------------------------------------------- */}
            {/* CONFIRMATION & ROLE ASSIGNMENT SECTION (CHO TAB 1 & 2)       */}
            {/* ------------------------------------------------------------- */}
            {selectedAccount && modalMode !== 'DIRECT_INPUT' ? (
              <form onSubmit={handleAddMember} className="pt-2.5 border-t border-[#222B35] space-y-2.5 text-xs">
                <div className="p-2.5 bg-[#161D26] border border-[#C5A880]/60 rounded-none flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-[#C5A880]" />
                    <span className="text-white font-bold text-xs">{selectedAccount.fullName}</span>
                    <span className="text-gray-400 font-mono text-xs">({selectedAccount.phone})</span>
                  </div>
                  <span className="text-[11px] text-[#C5A880] font-medium">
                    {t('Đăng ký vào căn', 'Registering to')} {aptCode}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-gray-300 font-medium block mb-1">{t('Mối Quan Hệ:', 'Relationship:')}</label>
                    <select
                      value={newRelationship}
                      onChange={(e) => setNewRelationship(e.target.value)}
                      className="w-full bg-[#161B22] border border-[#2D3748] p-2 text-white rounded-none focus:border-[#C5A880] outline-none"
                    >
                      <option value="Vợ / Chồng">{t('Vợ / Chồng', 'Spouse')}</option>
                      <option value="Con">{t('Con', 'Child')}</option>
                      <option value="Bố / Mẹ">{t('Bố / Mẹ', 'Parents')}</option>
                      <option value="Anh / Chị / Em">{t('Anh / Chị / Em', 'Siblings')}</option>
                      <option value="Người thân khác">{t('Người thân khác', 'Other relative')}</option>
                      <option value="Người giúp việc / Bảo mẫu">{t('Người giúp việc / Bảo mẫu', 'Housekeeper / Nanny')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-gray-300 font-medium block mb-1">{t('Biển Số Xe (tùy chọn):', 'License Plate (optional):')}</label>
                    <input
                      type="text"
                      value={newLicensePlate}
                      onChange={(e) => setNewLicensePlate(e.target.value)}
                      placeholder="VD: 59P1-886.79"
                      className="w-full bg-[#161B22] border border-[#2D3748] p-2 text-white font-mono rounded-none focus:border-[#C5A880] outline-none uppercase"
                    />
                  </div>
                </div>

                <div className="pt-3 flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5 sm:gap-3 border-t border-[#222B35]">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="w-full sm:w-auto px-4 py-2.5 bg-transparent hover:bg-[#161D26] text-gray-400 hover:text-white rounded-none transition-colors cursor-pointer text-center text-xs"
                  >
                    {t('Hủy', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full sm:w-auto px-6 py-3 bg-[#C5A880] hover:bg-white text-[#0D1117] font-bold text-xs uppercase tracking-wider rounded-none shadow transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" /> {t('Đang Xử Lý...', 'Processing...')}
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4" /> {t('Thêm Thành Viên', 'Add Member')}
                      </>
                    )}
                  </button>
                </div>
              </form>
            ) : null}

          </div>
        </div>
      )}
    </>
  );
}
