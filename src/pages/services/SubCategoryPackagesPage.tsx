import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Edit2,
  ImageIcon,
  Layers,
  Loader2,
  Package,
  Plus,
  Trash2,
  Video,
  CornerDownRight,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { ServiceSubCategory, ServicePackage } from '../../types';
import { PackageFormModal } from './PackageFormModal';

interface PackageNode extends ServicePackage {
  subPackages: ServicePackage[];
}

interface SectionGroup {
  title: string | null;
  packages: PackageNode[];
}

const money = (v: string | number | null | undefined) => Number(v) || 0;

const PriceLine: React.FC<{ pkg: ServicePackage; startsAt?: boolean }> = ({ pkg, startsAt }) => {
  const orig = money(pkg.originalPrice);
  const disc = money(pkg.discountedPrice);
  const savings = orig > disc ? orig - disc : 0;
  const pct = orig > 0 && savings > 0 ? Math.round((savings / orig) * 100) : 0;
  return (
    <div className="flex items-center gap-2.5 mt-1 flex-wrap">
      {startsAt && <span className="text-[10px] font-semibold text-gray-500 uppercase">Starts at</span>}
      <span className="text-xs font-extrabold text-indigo-700">₹{disc.toFixed(0)}</span>
      {orig > disc && <span className="text-[11px] text-gray-400 line-through">₹{orig.toFixed(0)}</span>}
      {savings > 0 && (
        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
          {pct}% OFF
        </span>
      )}
      {pkg.duration && <span className="text-[11px] text-gray-500 font-medium">• {pkg.duration}</span>}
      {pkg.pricePerUnitLabel && <span className="text-[11px] text-gray-400">• {pkg.pricePerUnitLabel}</span>}
    </div>
  );
};

const Thumb: React.FC<{ pkg: ServicePackage; size: string }> = ({ pkg, size }) =>
  pkg.cardImage ? (
    <img src={pkg.cardImage} alt={pkg.name} className={`${size} rounded-xl object-cover shrink-0 border border-gray-200`} />
  ) : (
    <div className={`${size} rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0`}>
      <ImageIcon className="w-5 h-5 text-indigo-400" />
    </div>
  );

export const SubCategoryPackagesPage: React.FC = () => {
  const { categoryId, subCategoryId } = useParams<{ categoryId: string; subCategoryId: string }>();
  const queryClient = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPackage, setEditingPackage] = useState<ServicePackage | null>(null);
  const [parentForNew, setParentForNew] = useState<ServicePackage | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: subCategories = [], isLoading: subLoading } = useQuery({
    queryKey: ['sub-categories', categoryId],
    queryFn: async () => {
      const res = await apiClient.get<{ success: boolean; data: ServiceSubCategory[] }>(
        `/admin/categories/${categoryId}/sub-categories`
      );
      return res.data.data;
    },
    enabled: !!categoryId,
  });
  const subCategory = subCategories.find((s) => s.id === subCategoryId);

  const { data: categoryServices = [], isLoading: svcLoading } = useQuery({
    queryKey: ['category-services', categoryId],
    queryFn: async () => {
      const res = await apiClient.get(`/admin/services?limit=100&categoryId=${categoryId}`);
      return res.data?.data || [];
    },
    enabled: !!categoryId,
  });

  // All packages of the services in this sub-category (flat), then nested by parentPackageId.
  const flatPackages: ServicePackage[] = categoryServices
    .filter((s: any) => s.subCategoryId === subCategoryId)
    .flatMap((s: any) => (s.packages || []) as ServicePackage[]);

  const childrenByParent = new Map<string, ServicePackage[]>();
  for (const p of flatPackages) {
    if (p.parentPackageId) {
      const list = childrenByParent.get(p.parentPackageId) ?? [];
      list.push(p);
      childrenByParent.set(p.parentPackageId, list);
    }
  }
  const topLevel: PackageNode[] = flatPackages
    .filter((p) => !p.parentPackageId)
    .map((p) => ({ ...p, subPackages: childrenByParent.get(p.id) ?? [] }));

  const existingSections = Array.from(
    new Set(topLevel.map((p) => p.sectionTitle?.trim()).filter((t): t is string => !!t))
  );

  // A package with a section title starts a new section; following untitled packages join it.
  const sections: SectionGroup[] = [];
  let active: SectionGroup | null = null;
  for (const pkg of topLevel) {
    if (pkg.sectionTitle && pkg.sectionTitle.trim()) {
      active = { title: pkg.sectionTitle.trim(), packages: [pkg] };
      sections.push(active);
    } else {
      if (!active) {
        active = { title: null, packages: [] };
        sections.push(active);
      }
      active.packages.push(pkg);
    }
  }

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['category-services'] });
    queryClient.invalidateQueries({ queryKey: ['sub-categories'] });
    queryClient.invalidateQueries({ queryKey: ['all-catalog-services-list'] });
  };

  const deleteMutation = useMutation({
    mutationFn: async (pkgId: string) => {
      await apiClient.delete(`/admin/packages/${pkgId}`);
    },
    onSuccess: refresh,
    onError: (err: any) => {
      setErrorMsg(err.response?.data?.error?.message || err.message || 'Failed to delete package');
    },
  });

  const handleDelete = (pkg: ServicePackage, subCount: number) => {
    const extra = subCount > 0 ? ` and its ${subCount} sub-package${subCount === 1 ? '' : 's'}` : '';
    if (window.confirm(`Delete "${pkg.name}"${extra}?`)) {
      setErrorMsg(null);
      deleteMutation.mutate(pkg.id);
    }
  };

  const openCreate = () => {
    setEditingPackage(null);
    setParentForNew(null);
    setModalOpen(true);
  };
  const openEdit = (pkg: ServicePackage) => {
    setEditingPackage(pkg);
    setParentForNew(null);
    setModalOpen(true);
  };
  const openAddSub = (parent: ServicePackage) => {
    setEditingPackage(null);
    setParentForNew(parent);
    setModalOpen(true);
  };
  const closeModal = () => {
    setModalOpen(false);
    setEditingPackage(null);
    setParentForNew(null);
  };

  if (subLoading || svcLoading) {
    return (
      <div className="flex items-center gap-3 p-4 bg-white rounded-2xl border border-gray-200">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
        <span className="text-sm text-gray-500">Loading packages…</span>
      </div>
    );
  }

  if (!subCategory) {
    return (
      <div className="p-6 bg-white rounded-2xl border border-gray-200 text-sm text-gray-600 space-y-3">
        <p>Sub-category not found.</p>
        <Link to={`/our-app/services/${categoryId}`} className="text-indigo-600 font-semibold">
          ← Back to sub-categories
        </Link>
      </div>
    );
  }

  const thumb = subCategory.bannerImages?.[0] || subCategory.iconUrl;
  const totalCount = flatPackages.length;

  return (
    <div className="flex-1 flex flex-col w-full space-y-4">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-2xs space-y-3">
        <Link
          to={`/our-app/services/${categoryId}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-indigo-600"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to sub-categories
        </Link>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-14 rounded-xl overflow-hidden bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
              {thumb ? (
                <img src={thumb} alt={subCategory.name} className="w-full h-full object-cover" />
              ) : (
                <Layers className="w-6 h-6 text-indigo-500" />
              )}
            </div>
            <div>
              <h1 className="text-lg font-bold text-gray-900">{subCategory.name}</h1>
              <p className="text-xs text-gray-500 mt-0.5">
                {totalCount} {totalCount === 1 ? 'package' : 'packages'} (including sub-packages)
              </p>
            </div>
          </div>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition shadow-sm shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Package
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Packages */}
      <div className="bg-white rounded-2xl border border-gray-200/90 shadow-2xs p-5">
        {topLevel.length === 0 ? (
          <div className="py-12 text-center text-xs text-gray-500 space-y-2">
            <Package className="w-8 h-8 text-gray-300 mx-auto" />
            <p className="font-semibold text-gray-600">No packages in this sub-category yet.</p>
            <button
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition mt-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Package
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {sections.map((sec, secIdx) => (
              <div key={secIdx} className="rounded-xl border border-gray-200/90 overflow-hidden">
                {(sec.title || sections.length > 1) && (
                  <div className="bg-gradient-to-r from-indigo-50 via-purple-50/50 to-white px-4 py-2.5 border-b border-indigo-100 flex items-center gap-2">
                    <Layers className="w-4 h-4 text-indigo-600" />
                    <h4 className="font-bold text-xs text-indigo-950 uppercase tracking-wide">
                      {sec.title || 'General Packages'}
                    </h4>
                  </div>
                )}
                <div className="divide-y divide-gray-100">
                  {sec.packages.map((pkg) => {
                    const hasSubs = pkg.subPackages.length > 0;
                    const cheapest = hasSubs
                      ? pkg.subPackages.reduce((a, b) =>
                          money(b.discountedPrice) < money(a.discountedPrice) ? b : a
                        )
                      : null;
                    return (
                      <div key={pkg.id} className="p-3">
                        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                          <Thumb pkg={pkg} size="w-14 h-14" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-sm text-gray-900">{pkg.name}</span>
                              {pkg.badgeText && (
                                <span className="text-[9px] px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full font-bold">
                                  {pkg.badgeText}
                                </span>
                              )}
                              {pkg.detailBannerVideo && (
                                <span className="text-[9px] px-1.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded font-semibold inline-flex items-center gap-1">
                                  <Video className="w-2.5 h-2.5" /> Video
                                </span>
                              )}
                              {hasSubs && (
                                <span className="text-[10px] px-2 py-0.5 bg-purple-50 text-purple-700 border border-purple-200 rounded-full font-semibold">
                                  {pkg.subPackages.length} sub-package{pkg.subPackages.length === 1 ? '' : 's'}
                                </span>
                              )}
                            </div>
                            <PriceLine pkg={cheapest ?? pkg} startsAt={hasSubs} />
                          </div>
                          <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                            <button
                              type="button"
                              onClick={() => openAddSub(pkg)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition"
                              title="Add sub-package"
                            >
                              <Plus className="w-3 h-3" />
                              Add Sub-Package
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(pkg)}
                              className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                              title="Edit package"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(pkg, pkg.subPackages.length)}
                              className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                              title="Delete package"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {hasSubs && (
                          <div className="mt-3 ml-4 sm:ml-10 pl-3 border-l-2 border-indigo-100 space-y-2">
                            {pkg.subPackages.map((sub) => (
                              <div
                                key={sub.id}
                                className="flex flex-col sm:flex-row items-start sm:items-center gap-3 p-2.5 bg-gray-50/70 rounded-lg border border-gray-100"
                              >
                                <CornerDownRight className="w-3.5 h-3.5 text-indigo-300 shrink-0 hidden sm:block" />
                                <Thumb pkg={sub} size="w-10 h-10" />
                                <div className="flex-1 min-w-0">
                                  <span className="font-semibold text-xs text-gray-900">{sub.name}</span>
                                  <PriceLine pkg={sub} />
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openEdit(sub)}
                                    className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                                    title="Edit sub-package"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(sub, 0)}
                                    className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                                    title="Delete sub-package"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <PackageFormModal
        isOpen={modalOpen}
        onClose={closeModal}
        subCategory={subCategory}
        existing={editingPackage}
        parentPackage={parentForNew}
        existingSections={existingSections}
        onSuccess={() => {
          refresh();
          closeModal();
        }}
      />
    </div>
  );
};

export default SubCategoryPackagesPage;
