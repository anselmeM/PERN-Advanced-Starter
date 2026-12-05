/* eslint-disable */

const express = require('express');
const { rateLimit } = require('express-rate-limit');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const app = express();

require('dotenv').config();

// Import DB
const db = require('./db');

// config
const PORT = process.env.PORT || 3000;
app.set('trust proxy', 1);

// rate limit config
const apiLimiter = rateLimit({
  windowMs: 15*60*1000, // 15 minutes
  limit: 100, // limit each IP to 100 requests
});

// middleware
app.use('/api/', apiLimiter); // activate limiter for api calls only
app.use(morgan('tiny')); // server logger
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      ...helmet.contentSecurityPolicy.getDefaultDirectives(),
      "img-src": ["'self'","data:","https://raw.githubusercontent.com/","https://snyk.io/"],
    }
  },
})); // header security
if (process.env.CORS_ORIGIN) {
  app.use(cors({ origin: process.env.CORS_ORIGIN, credentials: true }));
}
app.use(cookieParser());
app.use(express.urlencoded({ extended: false }));
app.use(express.json({ limit: '7mb' }));

// serve static/build files
app.use(express.static('dist'));

// api controllers/routers
const auth = require('./routes/auth');
const inventory = require('./routes/inventory');
const assets = require('./routes/assets');
const customers = require('./routes/customers');
const orders = require('./routes/orders');
const suppliers = require('./routes/suppliers');
const purchaseOrders = require('./routes/purchaseOrders');

app.use('/api/auth', auth);
app.use('/api/inventory', inventory);
app.use('/api/assets', assets);
app.use('/api/customers', customers);
app.use('/api/orders', orders);
app.use('/api/suppliers', suppliers);
app.use('/api/purchase-orders', purchaseOrders);

// test for client comm to server
app.get('/api/hello', (req, res) => {
  res.send({ message: "Hello there!" });
});

app.use((error, req, res, next) => {
  if (!error.status || error.status >= 500) {
    console.error('Request failed:', error);
  }
  if (res.headersSent) {
    return next(error);
  }
  return res.status(error.status || 500).json({
    error: error.status ? error.message : 'An unexpected error occurred.'
  });
});

if (require.main === module) {
  app.listen(PORT, () => console.log('Server OK'));
}

module.exports = app;
