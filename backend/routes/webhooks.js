'use strict';

const express = require('express');
const auth = require('../middleware/auth');
const demo = require('../middleware/demo');
const validId = require('../middleware/validId');
const { requirePaidSubscription } = require('../middleware/saas');
const { webhookTestLimiter } = require('../middleware/rateLimiter');
const controllers = require('../controllers/webhooks');

const router = express.Router();

router.get('/webhooks', auth, demo, controllers.listWebhooks);
router.post('/webhooks', auth, demo, requirePaidSubscription, controllers.createWebhook);
router.patch('/webhooks/:id', auth, demo, validId, requirePaidSubscription, controllers.updateWebhook);
router.delete('/webhooks/:id', auth, demo, validId, controllers.deleteWebhook);
router.get('/webhooks/:id/secret', auth, demo, validId, controllers.getWebhookSecret);
router.post(
    '/webhooks/:id/test',
    auth,
    demo,
    validId,
    requirePaidSubscription,
    webhookTestLimiter,
    controllers.testWebhook
);

module.exports = router;
