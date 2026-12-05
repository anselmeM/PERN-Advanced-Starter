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
  ["confirmed", "Confirmed"],
  ["fulfilled", "Fulfilled"],
  ["cancelled", "Cancelled"]
];

function currency(cents) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD"
  }).format(Number(cents || 0) / 100);
}

function CustomerDialog({ open, onClose, onCreated }) {
  const [form, setForm] = React.useState({ name: "", email: "", phone: "", notes: "" });
  const [error, setError] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const submit = async event => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await axios.post("/api/customers", form);
      setForm({ name: "", email: "", phone: "", notes: "" });
      onCreated();
      onClose();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to create customer.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <Box component="form" onSubmit={submit}>
        <DialogTitle>Add customer</DialogTitle>
        <DialogContent>
          {error ? <Alert severity="error" sx={{ mt: 1, mb: 2 }}>{error}</Alert> : null}
          <Stack spacing={2} sx={{ mt: 1 }}>
            {[
              ["name", "Customer name", "text"],
              ["email", "Email", "email"],
              ["phone", "Phone", "tel"]
            ].map(([name, label, type]) => (
              <TextField
                key={name}
                label={label}
                name={name}
                type={type}
                value={form[name]}
                onChange={event => setForm(current => ({ ...current, [name]: event.target.value }))}
                required={name === "name"}
              />
            ))}
            <TextField
              label="Notes"
              value={form.notes}
              onChange={event => setForm(current => ({ ...current, notes: event.target.value }))}
              multiline
              minRows={2}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={saving}>Add customer</Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

function OrderDialog({ open, onClose, customers, products, onCreated }) {
  const [customerId, setCustomerId] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [items, setItems] = React.useState([{ productId: "", quantity: 1 }]);
  const [error, setError] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const selectedProducts = new Map(products.map(product => [product.id, product]));
  const total = items.reduce((sum, item) => {
    const product = selectedProducts.get(item.productId);
    return sum + (product ? product.unit_price_cents * Number(item.quantity || 0) : 0);
  }, 0);

  const updateItem = (index, patch) => {
    setItems(current => current.map((item, itemIndex) => (
      itemIndex === index ? { ...item, ...patch } : item
    )));
  };

  const submit = async event => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await axios.post("/api/orders", {
        customerId,
        notes,
        items: items.map(item => ({ ...item, quantity: Number(item.quantity) }))
      });
      setCustomerId("");
      setNotes("");
      setItems([{ productId: "", quantity: 1 }]);
      onCreated();
      onClose();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to create order.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <Box component="form" onSubmit={submit}>
        <DialogTitle>New sales order</DialogTitle>
        <DialogContent>
          {error ? <Alert severity="error" sx={{ mt: 1, mb: 2 }}>{error}</Alert> : null}
          <Stack spacing={2} sx={{ mt: 1 }}>
            <FormControl required>
              <InputLabel>Customer</InputLabel>
              <Select
                label="Customer"
                value={customerId}
                onChange={event => setCustomerId(event.target.value)}
              >
                {customers.map(customer => (
                  <MenuItem key={customer.id} value={customer.id}>{customer.name}</MenuItem>
                ))}
              </Select>
            </FormControl>
            {items.map((item, index) => (
              <Stack key={index} direction={{ xs: "column", sm: "row" }} spacing={1} alignItems="center">
                <FormControl sx={{ flexGrow: 1 }} required>
                  <InputLabel>Product</InputLabel>
                  <Select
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
                        {product.name} · {product.stock_quantity} available · {currency(product.unit_price_cents)}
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
                  sx={{ width: { xs: "100%", sm: 120 } }}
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
            <Button
              startIcon={<AddIcon />}
              onClick={() => setItems(current => [...current, { productId: "", quantity: 1 }])}
              disabled={items.length >= 100}
            >
              Add line
            </Button>
            <TextField
              label="Order notes"
              value={notes}
              onChange={event => setNotes(event.target.value)}
              multiline
              minRows={2}
            />
            <Typography variant="h6" textAlign="right">Subtotal: {currency(total)}</Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={saving || customers.length === 0 || products.length === 0}>
            Save draft
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

function OrderDetails({ orderId, open, onClose, onChanged }) {
  const [details, setDetails] = React.useState(null);
  const [error, setError] = React.useState("");

  const load = React.useCallback(async () => {
    if (!orderId) return;
    try {
      const { data } = await axios.get(`/api/orders/${orderId}`);
      setDetails(data);
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to load order.");
    }
  }, [orderId]);

  React.useEffect(() => {
    if (open) load();
  }, [open, load]);

  const transition = async action => {
    try {
      await axios.post(`/api/orders/${orderId}/${action}`);
      await load();
      onChanged();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to update order.");
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>
        {details ? `SO-${details.order.order_number} · ${details.order.customer_name}` : "Order details"}
      </DialogTitle>
      <DialogContent>
        {error ? <Alert severity="error" sx={{ mt: 1, mb: 2 }}>{error}</Alert> : null}
        {details ? (
          <>
            <Stack direction="row" justifyContent="space-between" sx={{ mb: 2 }}>
              <Chip label={details.order.status} />
              <Typography variant="h6">{currency(details.order.subtotal_cents)}</Typography>
            </Stack>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>SKU</TableCell>
                  <TableCell>Product</TableCell>
                  <TableCell align="right">Quantity</TableCell>
                  <TableCell align="right">Unit</TableCell>
                  <TableCell align="right">Total</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {details.items.map(item => (
                  <TableRow key={item.id}>
                    <TableCell>{item.sku}</TableCell>
                    <TableCell>{item.product_name}</TableCell>
                    <TableCell align="right">{item.quantity}</TableCell>
                    <TableCell align="right">{currency(item.unit_price_cents)}</TableCell>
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
        {details?.order.status === "draft" ? <Button onClick={() => transition("confirm")}>Confirm order</Button> : null}
        {details?.order.status === "confirmed" ? <Button onClick={() => transition("fulfill")}>Mark fulfilled</Button> : null}
        {["draft", "confirmed"].includes(details?.order.status) ? (
          <Button color="error" onClick={() => transition("cancel")}>Cancel order</Button>
        ) : null}
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function OrdersPage({ products, onInventoryChanged }) {
  const [customers, setCustomers] = React.useState([]);
  const [orders, setOrders] = React.useState([]);
  const [status, setStatus] = React.useState("");
  const [customerDialog, setCustomerDialog] = React.useState(false);
  const [orderDialog, setOrderDialog] = React.useState(false);
  const [selectedOrderId, setSelectedOrderId] = React.useState("");
  const [error, setError] = React.useState("");

  const load = React.useCallback(async () => {
    try {
      const params = status ? { status } : {};
      const [customerResponse, orderResponse] = await Promise.all([
        axios.get("/api/customers"),
        axios.get("/api/orders", { params })
      ]);
      setCustomers(customerResponse.data);
      setOrders(orderResponse.data);
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to load orders.");
    }
  }, [status]);

  React.useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" alignItems={{ xs: "stretch", md: "center" }} spacing={2} sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h4" fontWeight={700}>Sales orders</Typography>
          <Typography color="text.secondary">Create drafts, reserve stock, and track fulfillment.</Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" onClick={() => setCustomerDialog(true)}>Add customer</Button>
          <Button variant="contained" onClick={() => setOrderDialog(true)} disabled={customers.length === 0 || products.length === 0}>New order</Button>
        </Stack>
      </Stack>
      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      <FormControl sx={{ minWidth: 180, mb: 2 }}>
        <InputLabel>Status</InputLabel>
        <Select label="Status" value={status} onChange={event => setStatus(event.target.value)}>
          <MenuItem value="">All statuses</MenuItem>
          {statusOptions.map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
        </Select>
      </FormControl>
      <Card>
        <CardContent>
          {orders.length === 0 ? (
            <Box sx={{ py: 8, textAlign: "center" }}>
              <Typography variant="h6">No orders yet</Typography>
              <Typography color="text.secondary">Add a customer, then create a draft order.</Typography>
            </Box>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Order</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Items</TableCell>
                  <TableCell align="right">Subtotal</TableCell>
                  <TableCell align="right">Created</TableCell>
                  <TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {orders.map(order => (
                  <TableRow key={order.id} hover>
                    <TableCell>SO-{order.order_number}</TableCell>
                    <TableCell>{order.customer_name}</TableCell>
                    <TableCell><Chip size="small" label={order.status} /></TableCell>
                    <TableCell align="right">{order.item_count}</TableCell>
                    <TableCell align="right">{currency(order.subtotal_cents)}</TableCell>
                    <TableCell align="right">{new Date(order.created_at).toLocaleDateString()}</TableCell>
                    <TableCell align="right">
                      <Button size="small" onClick={() => setSelectedOrderId(order.id)}>View</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <CustomerDialog open={customerDialog} onClose={() => setCustomerDialog(false)} onCreated={load} />
      <OrderDialog
        open={orderDialog}
        onClose={() => setOrderDialog(false)}
        customers={customers}
        products={products}
        onCreated={load}
      />
      <OrderDetails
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
