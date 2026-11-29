import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Brand, Category, Product } from '../types/api';
import { HeroSection } from '../components/HeroSection';
import { BestSellersSection } from '../components/BestSellersSection';
import { BrandsShowcase } from '../components/BrandsShowcase';

interface HomePageProps {
  categories: Category[];
  brands: Brand[];
  products: Product[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  onClearFilters: () => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart?: (product: Product, isBuyNow?: boolean) => void;
  compareIds?: string[];
  onToggleCompare?: (product: Product) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  categories,
  brands,
  products,
  loading,
  error,
  searchQuery,
  onClearFilters,
  onAddToCart,
  compareIds = [],
  onToggleCompare,
}) => {
  const navigate = useNavigate();
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedBrandId, setSelectedBrandId] = useState<string | null>(null);

  const handleClearAllHomeFilters = () => {
    setSelectedCategoryId(null);
    setSelectedBrandId(null);
    onClearFilters();
  };

  return (
    <>
      {/* Hero Section with Clickbuy-style Mega Menu Hover Flyout */}
      <HeroSection
        categories={categories}
        brands={brands}
        products={products}
        onNavigateCategory={(catSlug, brandSlug) => {
          if (brandSlug) {
            navigate(`/category/${catSlug}?brand=${brandSlug}`);
          } else {
            navigate(`/category/${catSlug}`);
          }
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onSearchHot={(query) => {
          navigate(`/category/all?q=${encodeURIComponent(query)}`);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Best Sellers Section */}
      <BestSellersSection
        products={products}
        categories={categories}
        brands={brands}
        loading={loading}
        error={error}
        selectedCategoryId={selectedCategoryId}
        onSelectCategory={(catId) => {
          setSelectedCategoryId((prev) => (prev === catId ? null : catId));
        }}
        selectedBrandId={selectedBrandId}
        onSelectBrand={(brandId) => {
          setSelectedBrandId((prev) => (prev === brandId ? null : brandId));
        }}
        searchQuery={searchQuery}
        onClearFilters={handleClearAllHomeFilters}
        onSelectProduct={(product) => {
          navigate(`/product/${product.slug}`);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onAddToCart={onAddToCart}
        compareIds={compareIds}
        onToggleCompare={onToggleCompare}
      />

      {/* Official Brands Showcase */}
      <BrandsShowcase
        brands={brands}
        selectedBrandId={selectedBrandId}
        onSelectBrand={(brandId) => {
          setSelectedBrandId((prev) => (prev === brandId ? null : brandId));
        }}
      />
    </>
  );
};


