import reference from '../../../desin/dash4.jpg';
import { categoryImageSamples } from '../../data/admin/categoriesDemo';
import ProductImage from './ProductImage';
import { Layers } from 'lucide-react';

export default function CategoryImage({ image, alt, className = '' }) {
  if (!image?.url && image?.kind !== 'category-reference') return <span className={`flex items-center justify-center bg-slate-50 text-slate-300 ${className}`} role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true}><Layers size={48} /></span>;
  const sample = image?.kind === 'category-reference' && categoryImageSamples.find(item => item.id === image.reference_id);
  if (sample) return <svg viewBox={sample.viewBox} className={`overflow-hidden ${className}`} role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true} focusable="false"><image href={reference} width="1600" height="901" /></svg>;
  return <ProductImage image={image} alt={alt} className={className} />;
}
