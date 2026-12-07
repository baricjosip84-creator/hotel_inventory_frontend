import type { Dispatch, FormEvent, SetStateAction } from 'react';
import type { ProductItem, SupplierItem } from '../../types/inventory';
import type { ProductFormState } from './productCoreApi';
import { styles } from './productStyles';
import { getActiveTenantCurrency } from '../../lib/tenantCurrency';
import { useAppTranslation } from '../../i18n/I18nContext';

type ProductFormPanelProps = {
  editingProduct: ProductItem | null;
  form: ProductFormState;
  suppliers: SupplierItem[];
  suppliersQuery: { isLoading: boolean; isError: boolean };
  canManageProducts: boolean;
  canViewSuppliers: boolean;
  isSubmitting: boolean;
  formError: string | null;
  formMessage: string | null;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancelEdit: () => void;
  setForm: Dispatch<SetStateAction<ProductFormState>>;
};

export function ProductFormPanel({
  editingProduct,
  form,
  suppliers,
  suppliersQuery,
  canManageProducts,
  canViewSuppliers,
  isSubmitting,
  formError,
  formMessage,
  onSubmit,
  onCancelEdit,
  setForm
}: ProductFormPanelProps) {
  const { ui } = useAppTranslation();
  const fieldsDisabled = isSubmitting || !canManageProducts;
  const supplierFieldDisabled = fieldsDisabled || !canViewSuppliers || suppliersQuery.isLoading || suppliersQuery.isError;
  const currentSupplierMissing = Boolean(
    form.supplier_id
    && !suppliers.some((supplier) => supplier.id === form.supplier_id)
  );
  const submitDisabled = fieldsDisabled || !form.sku.trim() || !form.name.trim() || !form.unit.trim();

  return (
    <section data-tenant-form-surface="true" data-tenant-form-extension="true" id="product-form-panel" style={styles.panel}>
      <h3 data-tenant-form-heading="true" style={styles.panelTitle}>{editingProduct ? ui('Edit Product') : ui('Create Product')}</h3>
      <p style={styles.panelSubtitle}>
        {canManageProducts
          ? ui('Maintain product master records used across stock, shipments, receiving, alerts, and reporting.')
          : ui('This form is read-only because the current role does not have products.write permission.')}
      </p>
      <p style={styles.panelSubtitle}>
        {ui("Barcode here is the backward-compatible default package barcode. Additional package barcodes are managed from the Product List.")}
      </p>

      {formError ? <div style={styles.errorBox}>{formError}</div> : null}
      {formMessage ? <div style={styles.successBox}>{formMessage}</div> : null}

      <form onSubmit={onSubmit} style={styles.formGrid}>
        <div>
          <label htmlFor="product-sku" style={styles.label}>SKU</label>
          <input
            id="product-sku"
            style={styles.input}
            value={form.sku}
            onChange={(event) => setForm((current) => ({ ...current, sku: event.target.value }))}
            placeholder={ui("Example: BEV-COFFEE-001")}
            required
            disabled={fieldsDisabled}
          />
          <div style={styles.fieldHint}>{ui("Required unique product code used by imports, integrations, and searches.")}</div>
        </div>

        <div>
          <label htmlFor="product-name" style={styles.label}>{ui("Product Name")}</label>
          <input
            id="product-name"
            style={styles.input}
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            placeholder={ui("Example: Coffee Beans Premium")}
            required
            disabled={fieldsDisabled}
          />
        </div>

        <div>
          <label htmlFor="product-category" style={styles.label}>{ui("Category")}</label>
          <input
            id="product-category"
            style={styles.input}
            value={form.category}
            onChange={(event) =>
              setForm((current) => ({ ...current, category: event.target.value }))
            }
            placeholder={ui("Example: Beverages")}
            disabled={fieldsDisabled}
          />
        </div>

        <div>
          <label htmlFor="product-unit" style={styles.label}>{ui("Unit")}</label>
          <input
            id="product-unit"
            style={styles.input}
            value={form.unit}
            onChange={(event) => setForm((current) => ({ ...current, unit: event.target.value }))}
            placeholder={ui("Example: bottle")}
            required
            disabled={fieldsDisabled}
          />
        </div>

        <div>
          <label htmlFor="product-min-stock" style={styles.label}>{ui("Minimum Stock")}</label>
          <input
            id="product-min-stock"
            style={styles.input}
            type="number"
            inputMode="decimal"
            min="0"
            value={form.min_stock}
            onChange={(event) =>
              setForm((current) => ({ ...current, min_stock: event.target.value }))
            }
            placeholder="0"
            disabled={fieldsDisabled}
          />
        </div>

        <div>
          <label htmlFor="product-standard-cost" style={styles.label}>{ui("Standard Unit Cost (")}{getActiveTenantCurrency()})</label>
          <input
            id="product-standard-cost"
            style={styles.input}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.0001"
            value={form.standard_unit_cost}
            onChange={(event) =>
              setForm((current) => ({ ...current, standard_unit_cost: event.target.value }))
            }
            placeholder={ui("Optional fallback cost")}
            disabled={fieldsDisabled}
          />
          <div style={styles.fieldHint}>{ui("Tenant-base cost in")} {getActiveTenantCurrency()}{ui("; used only when no compatible received movement cost exists yet.")}</div>
        </div>

        <div>
          <label htmlFor="product-supplier" style={styles.label}>{ui("Supplier")}</label>
          <select
            id="product-supplier"
            style={styles.input}
            value={form.supplier_id}
            onChange={(event) =>
              setForm((current) => ({ ...current, supplier_id: event.target.value }))
            }
            disabled={supplierFieldDisabled}
          >
            {!canViewSuppliers ? (
              <option value={form.supplier_id}>
                {editingProduct?.supplier_name || (form.supplier_id ? ui('Linked supplier unavailable') : ui('Supplier assignment unavailable for this role'))}
              </option>
            ) : suppliersQuery.isLoading ? (
              <option value={form.supplier_id}>{ui('Loading supplier options...')}</option>
            ) : suppliersQuery.isError ? (
              <option value={form.supplier_id}>{editingProduct?.supplier_name || ui('Supplier options unavailable')}</option>
            ) : (
              <>
                <option value="">{ui("No supplier assigned")}</option>
                {currentSupplierMissing ? (
                  <option value={form.supplier_id}>{editingProduct?.supplier_name || ui('Linked supplier unavailable')}</option>
                ) : null}
                {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.name}
              </option>
                ))}
              </>
            )}
          </select>
        </div>

        <div>
          <label htmlFor="product-default-barcode" style={styles.label}>{ui("Default Barcode")}</label>
          <input
            id="product-default-barcode"
            style={styles.input}
            value={form.barcode}
            onChange={(event) =>
              setForm((current) => ({ ...current, barcode: event.target.value }))
            }
            placeholder={ui("Scan or enter default package barcode")}
            disabled={fieldsDisabled}
          />
        </div>

        <div style={{ display: 'grid', gap: 8 }}>
          <label style={{ ...styles.label, display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={form.requires_lot_tracking} onChange={(event) => setForm((current) => ({ ...current, requires_lot_tracking: event.target.checked }))} disabled={fieldsDisabled} />
            {ui("Require lot / batch when stock is added")}
          </label>
          <label style={{ ...styles.label, display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={form.requires_expiry_date} onChange={(event) => setForm((current) => ({ ...current, requires_expiry_date: event.target.checked }))} disabled={fieldsDisabled} />
            {ui("Require expiry date when stock is added")}
          </label>
          <div style={styles.fieldHint}>{ui("Leave these off for products that do not need this tracking.")}</div>
        </div>

        <div style={styles.formActions}>
          <button
            type="submit"
            style={submitDisabled ? styles.disabledButton : styles.primaryButton}
            disabled={submitDisabled}
           data-tenant-form-action={editingProduct ? "save" : "create"}>
            {isSubmitting
              ? editingProduct
                ? ui('Updating...')
                : ui('Creating...')
              : editingProduct
                ? ui('Update Product')
                : ui('Create Product')}
          </button>

          {editingProduct ? (
            <button type="button" style={styles.secondaryButton} onClick={onCancelEdit} disabled={isSubmitting} data-tenant-form-action="cancel">
              {ui("Cancel")}
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
