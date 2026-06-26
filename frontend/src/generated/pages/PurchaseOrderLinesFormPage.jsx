// Purchase Order Lines — Form Page Extension
// This file is YOURS — it will NOT be overwritten on regeneration.
// Customise by passing extra fields or after-save logic.
import React from 'react'
import { PurchaseOrderLinesFormPageBase } from './PurchaseOrderLinesFormPageBase'

export default function PurchaseOrderLinesFormPage() {
  return (
    <PurchaseOrderLinesFormPageBase
      // extraFields={<YourCustomFields />}
      // onAfterSave={(record) => console.log('saved', record)}
    />
  )
}
