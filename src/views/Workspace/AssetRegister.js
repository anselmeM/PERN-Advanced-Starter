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
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography
} from "@mui/material";

const statuses = [
  ["available", "Available"],
  ["deployed", "Deployed"],
  ["in_repair", "In repair"],
  ["retired", "Retired"]
];

const emptyAsset = {
  name: "",
  manufacturer: "",
  model: "",
  serialNumber: "",
  macAddress: "",
  barcode: "",
  assetType: "network",
  location: "",
  assignee: "",
  status: "available",
  notes: "",
  photo: ""
};

function AddAssetDialog({ open, onClose, onCreated }) {
  const [form, setForm] = React.useState(emptyAsset);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [scanning, setScanning] = React.useState(false);
  const fileInput = React.useRef(null);

  const update = event => {
    setForm(current => ({ ...current, [event.target.name]: event.target.value }));
  };

  const readPhoto = event => {
    const [file] = event.target.files;
    if (!file) {
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPEG, PNG, or WebP photo.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Photo must be smaller than 5 MB.");
      return;
    }

    setError("");
    const reader = new FileReader();
    reader.onload = () => setForm(current => ({ ...current, photo: reader.result }));
    reader.readAsDataURL(file);
  };

  const scanBarcode = async () => {
    if (!form.photo) {
      setNotice("Capture a clear label photo first.");
      return;
    }
    if (!("BarcodeDetector" in window)) {
      setNotice("Barcode scanning is not available in this browser. Enter the value manually.");
      return;
    }

    setScanning(true);
    setNotice("");
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (formats.length === 0) {
        setNotice("No barcode formats are available in this browser.");
        return;
      }
      const response = await fetch(form.photo);
      const blob = await response.blob();
      const image = await createImageBitmap(blob);
      const detector = new window.BarcodeDetector({ formats });
      const codes = await detector.detect(image);
      image.close();
      if (codes[0]) {
        setForm(current => ({ ...current, barcode: codes[0].rawValue }));
        setNotice("Barcode detected. Review the extracted value before saving.");
      } else {
        setNotice("No barcode was found. Enter it manually or retake the photo.");
      }
    } catch {
      setNotice("The label could not be scanned. Try a clearer photo or enter the value manually.");
    } finally {
      setScanning(false);
    }
  };

  const submit = async event => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await axios.post("/api/assets", form);
      setForm(emptyAsset);
      onCreated();
      onClose();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to register asset.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <Box component="form" onSubmit={submit}>
        <DialogTitle>Register asset</DialogTitle>
        <DialogContent>
          <Alert severity="info" sx={{ my: 1 }}>
            Capture a label, scan any supported barcode or QR code, and review all extracted values. Credential-like text is redacted before storage.
          </Alert>
          {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
          {notice ? <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert> : null}
          <Grid container spacing={2}>
            <Grid item xs={12} md={5}>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={readPhoto}
                hidden
              />
              <Card variant="outlined" sx={{ minHeight: 280, display: "grid", placeItems: "center" }}>
                {form.photo ? (
                  <Box
                    component="img"
                    src={form.photo}
                    alt="Asset label preview"
                    sx={{ width: "100%", maxHeight: 360, objectFit: "contain" }}
                  />
                ) : (
                  <Stack alignItems="center" spacing={1} sx={{ p: 3 }}>
                    <Typography fontWeight={600}>Asset label photo</Typography>
                    <Typography color="text.secondary" textAlign="center">
                      Use the camera or choose an image up to 5 MB.
                    </Typography>
                  </Stack>
                )}
              </Card>
              <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                <Button variant="outlined" onClick={() => fileInput.current?.click()} fullWidth>
                  {form.photo ? "Replace photo" : "Capture photo"}
                </Button>
                <Button variant="outlined" onClick={scanBarcode} disabled={!form.photo || scanning} fullWidth>
                  {scanning ? "Scanning..." : "Scan code"}
                </Button>
              </Stack>
            </Grid>
            <Grid item xs={12} md={7}>
              <Stack spacing={2}>
                <TextField label="Asset name" name="name" value={form.name} onChange={update} required />
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                  <TextField label="Manufacturer" name="manufacturer" value={form.manufacturer} onChange={update} fullWidth />
                  <TextField label="Model" name="model" value={form.model} onChange={update} fullWidth />
                </Stack>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                  <TextField label="Serial number" name="serialNumber" value={form.serialNumber} onChange={update} fullWidth />
                  <TextField label="MAC address" name="macAddress" value={form.macAddress} onChange={update} fullWidth />
                </Stack>
                <TextField
                  label="Barcode or QR value"
                  name="barcode"
                  value={form.barcode}
                  onChange={update}
                  helperText="Review this value before saving."
                />
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                  <TextField label="Asset type" name="assetType" value={form.assetType} onChange={update} fullWidth required />
                  <TextField
                    select
                    label="Status"
                    name="status"
                    value={form.status}
                    onChange={update}
                    fullWidth
                  >
                    {statuses.map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
                  </TextField>
                </Stack>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                  <TextField label="Location" name="location" value={form.location} onChange={update} fullWidth />
                  <TextField label="Assignee" name="assignee" value={form.assignee} onChange={update} fullWidth />
                </Stack>
                <TextField label="Notes" name="notes" value={form.notes} onChange={update} multiline minRows={2} />
              </Stack>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={saving}>Register asset</Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

export default function AssetRegister() {
  const [assets, setAssets] = React.useState([]);
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [error, setError] = React.useState("");
  const [dialogOpen, setDialogOpen] = React.useState(false);

  const loadAssets = React.useCallback(async () => {
    try {
      const params = {};
      if (search) params.search = search;
      if (status) params.status = status;
      const { data } = await axios.get("/api/assets", { params });
      setAssets(data);
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Unable to load assets.");
    }
  }, [search, status]);

  React.useEffect(() => {
    const timeout = setTimeout(loadAssets, 300);
    return () => clearTimeout(timeout);
  }, [loadAssets]);

  return (
    <>
      <Stack
        direction={{ xs: "column", md: "row" }}
        justifyContent="space-between"
        alignItems={{ xs: "stretch", md: "center" }}
        spacing={2}
        sx={{ mb: 3 }}
      >
        <Box>
          <Typography variant="h4" fontWeight={700}>Assets</Typography>
          <Typography color="text.secondary">Register and locate deployed equipment.</Typography>
        </Box>
        <Button variant="contained" onClick={() => setDialogOpen(true)}>Register asset</Button>
      </Stack>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ mb: 3 }}>
        <TextField
          label="Search assets"
          value={search}
          onChange={event => setSearch(event.target.value)}
          fullWidth
        />
        <FormControl sx={{ minWidth: 180 }}>
          <InputLabel>Status</InputLabel>
          <Select
            label="Status"
            value={status}
            onChange={event => setStatus(event.target.value)}
          >
            <MenuItem value="">All statuses</MenuItem>
            {statuses.map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
          </Select>
        </FormControl>
      </Stack>
      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      {assets.length === 0 ? (
        <Card>
          <CardContent sx={{ py: 8, textAlign: "center" }}>
            <Typography variant="h6">No matching assets</Typography>
            <Typography color="text.secondary">Register equipment or change the filters.</Typography>
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2}>
          {assets.map(asset => (
            <Grid item xs={12} sm={6} md={4} key={asset.id}>
              <Card sx={{ height: "100%" }}>
                {asset.has_photo ? (
                  <Box
                    component="img"
                    src={`/api/assets/${asset.id}/photo`}
                    alt={`${asset.name} label`}
                    sx={{ width: "100%", height: 180, objectFit: "cover" }}
                  />
                ) : null}
                <CardContent>
                  <Stack direction="row" justifyContent="space-between" alignItems="start" sx={{ mb: 1 }}>
                    <Typography variant="h6">{asset.name}</Typography>
                    <Chip
                      size="small"
                      label={statuses.find(([value]) => value === asset.status)?.[1]}
                    />
                  </Stack>
                  <Typography color="text.secondary">
                    {[asset.manufacturer, asset.model].filter(Boolean).join(" · ") || asset.asset_type}
                  </Typography>
                  <Stack spacing={0.5} sx={{ mt: 2 }}>
                    {asset.serial_number ? <Typography variant="body2"><strong>Serial:</strong> {asset.serial_number}</Typography> : null}
                    {asset.mac_address ? <Typography variant="body2"><strong>MAC:</strong> {asset.mac_address}</Typography> : null}
                    {asset.location ? <Typography variant="body2"><strong>Location:</strong> {asset.location}</Typography> : null}
                    {asset.assignee ? <Typography variant="body2"><strong>Assigned:</strong> {asset.assignee}</Typography> : null}
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}
      <AddAssetDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onCreated={loadAssets}
      />
    </>
  );
}
