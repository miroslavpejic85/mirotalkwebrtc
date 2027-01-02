'use strict';

const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const swaggerDocument = yaml.load(fs.readFileSync(path.join(__dirname, '/../api/swagger.yaml'), 'utf8'));

// API docs (Scalar), generated from backend/api/swagger.yaml
router.get('/docs/openapi.json', (req, res) => res.json(swaggerDocument));
router.use('/docs', express.static(path.join(__dirname, '../api/docs')));

module.exports = router;
