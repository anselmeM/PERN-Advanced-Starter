import React from "react";
import axios from "axios";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";

const statusOptions = [
  ["draft", "Draft"],
  ["ordered", "Ordered"],
  ["received", "Received"],
  ["cancelled", "Cancelled"]
];

function currency(cents) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD"
  }).format(Number(cents || 0) / 100);
}

function SupplierDialog({ open, onClose, onCreated }) {
  const [form, setForm] = React.useState({
    name: "",
    email: "",
    phone: "",
    leadTimeDays: 0,
    notes: ""
  });
  const [error, setError] = React.useState("");

  const update = event => {
    setForm(current => ({
      ...current,
      [event.target.name]: event.target.name === "leadTimeDays"
        ? Number(event.target.value)
        : event.target.value
    }));
  };

  const submit = async event => {
    event.preventDefault();
    setError("");
    try {
      await axios.post("/api/suppliers", form);
      onCreated();
      onClose();
      setForm({ name: "", email: "", phone: "", leadTimeDays: 0, notes: "" });
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to create supplier.");
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <Box component="form" onSubmit={submit}>
        <DialogTitle>Add supplier</DialogTitle>
        <DialogContent>
          {error ? <Alert severity="error" sx={{ my: 1 }}>{error}</Alert> : null}
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Supplier name" name="name" value={form.name} onChange={update} required />
            <TextField label="Email" name="email" type="email" value={form.email} onChange={update} />
            <TextField label="Phone" name="phone" value={form.phone} onChange={update} />
            <TextField
              label="Lead time in days"
              name="leadTimeDays"
              type="number"
              value={form.leadTimeDays}
              onChange={update}
              inputProps={{ min: 0 }}
            />
            <TextField label="Notes" name="notes" value={form.notes} onChange={update} multiline minRows={2} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained">Add supplier</Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

function PurchaseDialog({ open, onClose, suppliers, products, onCreated }) {
  const [supplierId, setSupplierId] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [items, setItems] = React.useState([
    { productId: "", quantity: 1, unitCostCents: 0 }
  ]);
  const [error, setError] = React.useState("");

  const subtotal = items.reduce(
    (sum, item) => sum + Number(item.quantity || 0) * Number(item.unitCostCents || 0),
    0
  );

  const updateItem = (index, patch) => {
    setItems(current => current.map((item, itemIndex) => (
      itemIndex === index ? { ...item, ...patch } : item
    )));
  };

  const submit = async event => {
    event.preventDefault();
    setError("");
    try {
      await axios.post("/api/purchase-orders", {
        supplierId,
        notes,
        items: items.map(item => ({
          ...item,
          quantity: Number(item.quantity),
          unitCostCents: Number(item.unitCostCents)
        }))
      });
      setSupplierId("");
      setNotes("");
      setItems([{ productId: "", quantity: 1, unitCostCents: 0 }]);
      onCreated();
      onClose();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to create purchase order.");
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <Box component="form" onSubmit={submit}>
        <DialogTitle>New purchase order</DialogTitle>
        <DialogContent>
          {error ? <Alert severity="error" sx={{ my: 1 }}>{error}</Alert> : null}
          <Stack spacing={2} sx={{ mt: 1 }}>
            <FormControl required>
              <InputLabel id="purchase-supplier-label">Supplier</InputLabel>
              <Select
                labelId="purchase-supplier-label"
                id="purchase-supplier"
                label="Supplier"
                value={supplierId}
                onChange={event => setSupplierId(event.target.value)}
              >
                {suppliers.map(supplier => (
                  <MenuItem key={supplier.id} value={supplier.id}>
                    {supplier.name}{supplier.lead_time_days ? ` · ${supplier.lead_time_days} day lead time` : ""}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {items.map((item, index) => (
              <Stack key={index} direction={{ xs: "column", md: "row" }} spacing={1} alignItems="center">
                <FormControl sx={{ flexGrow: 1 }} required>
                  <InputLabel id={`purchase-product-label-${index}`}>Product</InputLabel>
                  <Select
                    labelId={`purchase-product-label-${index}`}
                    id={`purchase-product-${index}`}
                    label="Product"
                    value={item.productId}
                    onChange={event => updateItem(index, { productId: event.target.value })}
                  >
                    {products.map(product => (
                      <MenuItem
                        key={product.id}
                        value={product.id}
                        disabled={items.some((line, lineIndex) => lineIndex !== index && line.productId === product.id)}
                      >
                        {product.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <TextField
                  label="Quantity"
                  type="number"
                  value={item.quantity}
                  onChange={event => updateItem(index, { quantity: event.target.value })}
                  inputProps={{ min: 1 }}
                  sx={{ width: { xs: "100%", md: 120 } }}
                  required
                />
                <TextField
                  label="Unit cost (cents)"
                  type="number"
                  value={item.unitCostCents}
                  onChange={event => updateItem(index, { unitCostCents: event.target.value })}
                  inputProps={{ min: 0 }}
                  sx={{ width: { xs: "100%", md: 160 } }}
                  required
                />
                <IconButton
                  aria-label="Remove line"
                  disabled={items.length === 1}
                  onClick={() => setItems(current => current.filter((line, lineIndex) => lineIndex !== index))}
                >
                  <DeleteIcon />
                </IconButton>
              </Stack>
            ))}
            <Button startIcon={<AddIcon />} onClick={() => setItems(current => [
              ...current,
              { productId: "", quantity: 1, unitCostCents: 0 }
            ])}>
              Add line
            </Button>
            <TextField label="PO notes" value={notes} onChange={event => setNotes(event.target.value)} multiline minRows={2} />
            <Typography variant="h6" textAlign="right">Subtotal: {currency(subtotal)}</Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={!supplierId || products.length === 0}>
            Save draft
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

function PurchaseDetails({ orderId, open, onClose, onChanged }) {
  const [details, setDetails] = React.useState(null);
  const [error, setError] = React.useState("");

  const load = React.useCallback(async () => {
    if (!orderId) return;
    try {
      const { data } = await axios.get(`/api/purchase-orders/${orderId}`);
      setDetails(data);
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to load purchase order.");
    }
  }, [orderId]);

  React.useEffect(() => {
    if (open) load();
  }, [open, load]);

  const transition = async action => {
    try {
      await axios.post(`/api/purchase-orders/${orderId}/${action}`);
      await load();
      onChanged();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to update purchase order.");
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>
        {details ? `PO-${details.order.order_number} · ${details.order.supplier_name}` : "Purchase order"}
      </DialogTitle>
      <DialogContent>
        {error ? <Alert severity="error" sx={{ my: 1 }}>{error}</Alert> : null}
        {details ? (
          <>
            <Stack direction="row" justifyContent="space-between" sx={{ mb: 2 }}>
              <Chip label={details.order.status} />
              <Typography variant="h6">{currency(details.order.subtotal_cents)}</Typography>
            </Stack>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Product</TableCell>
                  <TableCell align="right">Quantity</TableCell>
                  <TableCell align="right">Unit cost</TableCell>
                  <TableCell align="right">Total</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {details.items.map(item => (
                  <TableRow key={item.id}>
                    <TableCell>{item.product_name}</TableCell>
                    <TableCell align="right">{item.quantity}</TableCell>
                    <TableCell align="right">{currency(item.unit_cost_cents)}</TableCell>
                    <TableCell align="right">{currency(item.line_total_cents)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Typography variant="h6" sx={{ mt: 3 }}>Activity</Typography>
            <Stack spacing={1} sx={{ mt: 1 }}>
              {details.events.map(event => (
                <Typography key={event.id} variant="body2" color="text.secondary">
                  <strong>{event.action}</strong> by {event.account_name} · {new Date(event.created_at).toLocaleString()}
                </Typography>
              ))}
            </Stack>
          </>
        ) : null}
      </DialogContent>
      <DialogActions>
        {details?.order.status === "draft" ? <Button onClick={() => transition("order")}>Place order</Button> : null}
        {details?.order.status === "ordered" ? <Button onClick={() => transition("receive")}>Receive stock</Button> : null}
        {["draft", "ordered"].includes(details?.order.status) ? (
          <Button color="error" onClick={() => transition("cancel")}>Cancel PO</Button>
        ) : null}
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function PurchasesPage({ products, onInventoryChanged }) {
  const [suppliers, setSuppliers] = React.useState([]);
  const [orders, setOrders] = React.useState([]);
  const [status, setStatus] = React.useState("");
  const [supplierDialog, setSupplierDialog] = React.useState(false);
  const [purchaseDialog, setPurchaseDialog] = React.useState(false);
  const [selectedOrderId, setSelectedOrderId] = React.useState("");
  const [error, setError] = React.useState("");

  const load = React.useCallback(async () => {
    try {
      const [supplierResponse, orderResponse] = await Promise.all([
        axios.get("/api/suppliers"),
        axios.get("/api/purchase-orders", { params: status ? { status } : {} })
      ]);
      setSuppliers(supplierResponse.data);
      setOrders(orderResponse.data);
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to load purchases.");
    }
  }, [status]);

  React.useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" alignItems={{ xs: "stretch", md: "center" }} spacing={2} sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h4" fontWeight={700}>Purchases</Typography>
          <Typography color="text.secondary">Order supplier stock and receive it into inventory.</Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" onClick={() => setSupplierDialog(true)}>Add supplier</Button>
          <Button variant="contained" onClick={() => setPurchaseDialog(true)} disabled={suppliers.length === 0 || products.length === 0}>New purchase</Button>
        </Stack>
      </Stack>
      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      <FormControl sx={{ minWidth: 180, mb: 2 }}>
        <InputLabel id="purchase-status-label">Status</InputLabel>
        <Select
          labelId="purchase-status-label"
          id="purchase-status"
          label="Status"
          value={status}
          onChange={event => setStatus(event.target.value)}
        >
          <MenuItem value="">All statuses</MenuItem>
          {statusOptions.map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
        </Select>
      </FormControl>
      <Card>
        <CardContent>
          {orders.length === 0 ? (
            <Box sx={{ py: 8, textAlign: "center" }}>
              <Typography variant="h6">No purchase orders yet</Typography>
              <Typography color="text.secondary">Add a supplier, then draft a purchase order.</Typography>
            </Box>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Purchase order</TableCell>
                  <TableCell>Supplier</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Items</TableCell>
                  <TableCell align="right">Cost</TableCell>
                  <TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {orders.map(order => (
                  <TableRow key={order.id} hover>
                    <TableCell>PO-{order.order_number}</TableCell>
                    <TableCell>{order.supplier_name}</TableCell>
                    <TableCell><Chip size="small" label={order.status} /></TableCell>
                    <TableCell align="right">{order.item_count}</TableCell>
                    <TableCell align="right">{currency(order.subtotal_cents)}</TableCell>
                    <TableCell align="right"><Button size="small" onClick={() => setSelectedOrderId(order.id)}>View</Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <SupplierDialog open={supplierDialog} onClose={() => setSupplierDialog(false)} onCreated={load} />
      <PurchaseDialog
        open={purchaseDialog}
        onClose={() => setPurchaseDialog(false)}
        suppliers={suppliers}
        products={products}
        onCreated={load}
      />
      <PurchaseDetails
        orderId={selectedOrderId}
        open={Boolean(selectedOrderId)}
        onClose={() => setSelectedOrderId("")}
        onChanged={() => {
          load();
          onInventoryChanged();
        }}
      />
    </>
  );
}
