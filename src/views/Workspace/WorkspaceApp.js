import React from "react";
import axios from "axios";
import {
  Alert,
  AppBar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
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
  Toolbar,
  Typography,
  ToggleButton,
  ToggleButtonGroup
} from "@mui/material";
import AssetRegister from "./AssetRegister";
import OrdersPage from "./OrdersPage";
import PurchasesPage from "./PurchasesPage";

const emptyProduct = {
  sku: "",
  name: "",
  description: "",
  unitPriceCents: "",
  stockQuantity: 0,
  reorderLevel: 0
};

function currency(cents) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD"
  }).format((cents || 0) / 100);
}

function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = React.useState("login");
  const [form, setForm] = React.useState({
    name: "",
    email: "",
    password: "",
    organizationName: ""
  });
  const [error, setError] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const update = event => {
    setForm(current => ({
      ...current,
      [event.target.name]: event.target.value
    }));
  };

  const submit = async event => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const { data } = await axios.post(`/api/auth/${mode}`, form);
      onAuthenticated(data);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to continue.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Container maxWidth="sm" sx={{ py: 10 }}>
      <Card>
        <CardContent sx={{ p: 4 }}>
          <Typography variant="h4" fontWeight={700} gutterBottom>
            Stockroom
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            Inventory and order operations for small teams.
          </Typography>
          <Stack direction="row" spacing={1} sx={{ mb: 3 }}>
            <Button
              variant={mode === "login" ? "contained" : "outlined"}
              onClick={() => setMode("login")}
            >
              Sign in
            </Button>
            <Button
              variant={mode === "register" ? "contained" : "outlined"}
              onClick={() => setMode("register")}
            >
              Create workspace
            </Button>
          </Stack>
          {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
          <Box component="form" onSubmit={submit}>
            <Stack spacing={2}>
              {mode === "register" ? (
                <>
                  <TextField
                    label="Your name"
                    name="name"
                    value={form.name}
                    onChange={update}
                    required
                  />
                  <TextField
                    label="Workspace name"
                    name="organizationName"
                    value={form.organizationName}
                    onChange={update}
                    required
                  />
                </>
              ) : null}
              <TextField
                label="Email"
                name="email"
                type="email"
                value={form.email}
                onChange={update}
                required
              />
              <TextField
                label="Password"
                name="password"
                type="password"
                value={form.password}
                onChange={update}
                inputProps={mode === "register" ? { minLength: 12 } : undefined}
                helperText={mode === "register" ? "Use at least 12 characters." : ""}
                required
              />
              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={submitting}
              >
                {submitting
                  ? "Working..."
                  : mode === "login"
                  ? "Sign in"
                  : "Create workspace"}
              </Button>
            </Stack>
          </Box>
        </CardContent>
      </Card>
    </Container>
  );
}

function ProductDialog({ open, onClose, onCreated }) {
  const [form, setForm] = React.useState(emptyProduct);
  const [error, setError] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const update = event => {
    const numeric = ["unitPriceCents", "stockQuantity", "reorderLevel"].includes(event.target.name);
    setForm(current => ({
      ...current,
      [event.target.name]: numeric ? Number(event.target.value) : event.target.value
    }));
  };

  const submit = async event => {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      await axios.post("/api/inventory/products", form);
      setForm(emptyProduct);
      onCreated();
      onClose();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to create product.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <Box component="form" onSubmit={submit}>
        <DialogTitle>Add product</DialogTitle>
        <DialogContent>
          {error ? <Alert severity="error" sx={{ mt: 1, mb: 2 }}>{error}</Alert> : null}
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="SKU" name="sku" value={form.sku} onChange={update} required />
            <TextField label="Product name" name="name" value={form.name} onChange={update} required />
            <TextField
              label="Description"
              name="description"
              value={form.description}
              onChange={update}
              multiline
              minRows={2}
            />
            <TextField
              label="Unit price in cents"
              name="unitPriceCents"
              type="number"
              value={form.unitPriceCents}
              onChange={update}
              inputProps={{ min: 0 }}
              required
            />
            <TextField
              label="Opening stock"
              name="stockQuantity"
              type="number"
              value={form.stockQuantity}
              onChange={update}
              inputProps={{ min: 0 }}
            />
            <TextField
              label="Low-stock level"
              name="reorderLevel"
              type="number"
              value={form.reorderLevel}
              onChange={update}
              inputProps={{ min: 0 }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={saving}>
            Add product
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

export default function WorkspaceApp() {
  const [session, setSession] = React.useState(null);
  const [products, setProducts] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [error, setError] = React.useState("");
  const [section, setSection] = React.useState("inventory");

  const loadProducts = React.useCallback(async () => {
    const { data } = await axios.get("/api/inventory/products");
    setProducts(data);
  }, []);

  React.useEffect(() => {
    axios.get("/api/auth/me")
      .then(async ({ data }) => {
        setSession(data);
        await loadProducts();
      })
      .catch(requestError => {
        if (requestError.response?.status !== 401) {
          setError("Unable to load the workspace.");
        }
      })
      .finally(() => setLoading(false));
  }, [loadProducts]);

  const authenticated = async data => {
    setSession({
      account: data.account,
      organization: data.organization,
      organizations: [data.organization]
    });
    await loadProducts();
  };

  const logout = async () => {
    await axios.post("/api/auth/logout");
    setSession(null);
    setProducts([]);
  };

  if (loading) {
    return <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center" }}><CircularProgress /></Box>;
  }

  if (!session) {
    return <AuthScreen onAuthenticated={authenticated} />;
  }

  const inventoryUnits = products.reduce((sum, product) => sum + product.stock_quantity, 0);
  const inventoryValue = products.reduce(
    (sum, product) => sum + product.stock_quantity * product.unit_price_cents,
    0
  );
  const lowStock = products.filter(product => product.stock_quantity <= product.reorder_level).length;

  return (
    <>
      <AppBar position="static">
        <Toolbar>
          <Typography variant="h6" sx={{ flexGrow: 1 }}>Stockroom</Typography>
          <FormControl size="small" sx={{ minWidth: 180, mr: 2 }}>
            <InputLabel sx={{ color: "inherit" }}>Workspace</InputLabel>
            <Select
              value={session.organization.id}
              label="Workspace"
              sx={{ color: "inherit" }}
              readOnly
            >
              {session.organizations.map(organization => (
                <MenuItem key={organization.id} value={organization.id}>{organization.name}</MenuItem>
              ))}
            </Select>
          </FormControl>
          <Typography sx={{ mr: 2 }}>{session.account.name}</Typography>
          <Button color="inherit" onClick={logout}>Sign out</Button>
        </Toolbar>
      </AppBar>
      <Container maxWidth="lg" sx={{ py: 4 }}>
        {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
        <ToggleButtonGroup
          value={section}
          exclusive
          onChange={(event, value) => value && setSection(value)}
          sx={{ mb: 3 }}
        >
          <ToggleButton value="inventory">Inventory</ToggleButton>
          <ToggleButton value="assets">Assets</ToggleButton>
          <ToggleButton value="orders">Orders</ToggleButton>
          <ToggleButton value="purchases">Purchases</ToggleButton>
        </ToggleButtonGroup>
        {section === "assets" ? (
          <AssetRegister />
        ) : section === "orders" ? (
          <OrdersPage products={products} onInventoryChanged={loadProducts} />
        ) : section === "purchases" ? (
          <PurchasesPage products={products} onInventoryChanged={loadProducts} />
        ) : (
        <>
        <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
          <Box>
            <Typography variant="h4" fontWeight={700}>Inventory</Typography>
            <Typography color="text.secondary">Monitor products and stock levels.</Typography>
          </Box>
          <Button variant="contained" onClick={() => setDialogOpen(true)}>Add product</Button>
        </Stack>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" }, gap: 2, mb: 3 }}>
          <Card><CardContent><Typography color="text.secondary">Products</Typography><Typography variant="h4">{products.length}</Typography></CardContent></Card>
          <Card><CardContent><Typography color="text.secondary">Units in stock</Typography><Typography variant="h4">{inventoryUnits}</Typography></CardContent></Card>
          <Card><CardContent><Typography color="text.secondary">Inventory value</Typography><Typography variant="h4">{currency(inventoryValue)}</Typography></CardContent></Card>
        </Box>
        <Card>
          <CardContent>
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
              <Typography variant="h6">Products</Typography>
              {lowStock > 0 ? <Chip color="warning" label={`${lowStock} low-stock`} /> : <Chip color="success" label="Stock healthy" />}
            </Stack>
            <Divider />
            {products.length === 0 ? (
              <Box sx={{ py: 8, textAlign: "center" }}>
                <Typography variant="h6">No products yet</Typography>
                <Typography color="text.secondary">Add your first product to start tracking inventory.</Typography>
              </Box>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>SKU</TableCell>
                    <TableCell>Product</TableCell>
                    <TableCell align="right">Unit price</TableCell>
                    <TableCell align="right">Stock</TableCell>
                    <TableCell>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {products.map(product => (
                    <TableRow key={product.id}>
                      <TableCell>{product.sku}</TableCell>
                      <TableCell>{product.name}</TableCell>
                      <TableCell align="right">{currency(product.unit_price_cents)}</TableCell>
                      <TableCell align="right">{product.stock_quantity}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          color={product.stock_quantity <= product.reorder_level ? "warning" : "success"}
                          label={product.stock_quantity <= product.reorder_level ? "Low stock" : "In stock"}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        </>
        )}
      </Container>
      <ProductDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onCreated={loadProducts}
      />
    </>
  );
}
