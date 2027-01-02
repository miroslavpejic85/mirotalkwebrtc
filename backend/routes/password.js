'use strict';

const express = require('express');
const router = express.Router();
const User = require('../models/users');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const logs = require('../common/logs');
const auth = require('../middleware/auth');
const requireStrings = require('../middleware/requireStrings');
const { sendPasswordResetEmail, sendPasswordChangeConfirmation } = require('../lib/nodemailer');
const { passwordResetLimiter } = require('../middleware/rateLimiter');
const { issueLoginSession, revokeAllSessions } = require('../common/loginSession');

const utils = require('../common/utils');
const { isValidEmail, isValidPassword, isDemo } = utils;

const log = new logs('PasswordReset');

const SERVER_URL = process.env.SERVER_URL;

const RESET_REQUESTED_RESPONSE = {
    message: 'If an account exists with this email, you will receive a password reset link',
};

async function sendResetLink(user) {
    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
    try {
        user.resetPasswordToken = resetPasswordToken;
        user.resetPasswordExpires = Date.now() + 3600000; // 1 hour
        await user.save();
        await sendPasswordResetEmail(user.username, user.email, `${SERVER_URL}/password-reset?token=${resetToken}`);
        log.info('Password reset email sent', { email: user.email });
    } catch (error) {
        log.error('Failed to send password reset email', { email: user.email, error: error.message });
        // Only this link: a newer request may have replaced it in the meantime.
        await User.updateOne(
            { _id: user._id, resetPasswordToken },
            { $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 } }
        );
    }
}

// Request password reset
router.post('/password/reset/request', passwordResetLimiter, requireStrings('email'), async (req, res) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json({ message: 'Email is required' });
        }

        const validMail = isValidEmail(email);
        if (validMail !== true) {
            return res.status(400).json({ message: validMail });
        }

        if (isDemo(email)) {
            return res.status(400).json({ message: 'Password reset is not allowed for demo account' });
        }

        const user = await User.findOne({ email: email.toLowerCase() });

        // Same answer, before any work for an existing account: neither the time nor a mail error tells if there is one.
        res.status(200).json(RESET_REQUESTED_RESPONSE);

        if (!user) {
            log.warn('Password reset requested for non-existent email', { email });
            return;
        }
        sendResetLink(user).catch((error) => log.error('Password reset cleanup error', { error: error.message }));
    } catch (error) {
        log.error('Password reset request error', { error: error.message });
        res.status(500).json({ message: 'Server error' });
    }
});

// Verify reset token
router.get('/password/reset/verify/:token', async (req, res) => {
    try {
        const { token } = req.params;

        const resetTokenHash = crypto.createHash('sha256').update(token).digest('hex');

        const user = await User.findOne({
            resetPasswordToken: resetTokenHash,
            resetPasswordExpires: { $gt: Date.now() },
        });

        if (!user) {
            return res.status(400).json({
                valid: false,
                message: 'Invalid or expired reset token',
            });
        }

        res.status(200).json({ valid: true });
    } catch (error) {
        log.error('Token verification error', { error: error.message });
        res.status(500).json({ message: 'Server error' });
    }
});

// Reset password
router.post('/password/reset/confirm', requireStrings('token', 'password'), async (req, res) => {
    try {
        const { token, password } = req.body;

        if (!token || !password) {
            return res.status(400).json({ message: 'Token and password are required' });
        }

        const validPassword = isValidPassword(password);
        if (validPassword !== true) {
            return res.status(400).json({ message: validPassword });
        }

        const resetTokenHash = crypto.createHash('sha256').update(token).digest('hex');

        const user = await User.findOne({
            resetPasswordToken: resetTokenHash,
            resetPasswordExpires: { $gt: Date.now() },
        });

        if (!user) {
            return res.status(400).json({ message: 'Invalid or expired reset token' });
        }

        // Hash the new password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        // Update password
        user.password = hashedPassword;
        user.resetPasswordToken = undefined;
        user.resetPasswordExpires = undefined;
        user.accountSetupPending = false;
        revokeAllSessions(user);
        await user.save();

        log.info('Password reset successful', { email: user.email });

        // Send confirmation email
        try {
            await sendPasswordChangeConfirmation(user.username, user.email);
        } catch (emailError) {
            log.error('Failed to send confirmation email', { error: emailError.message });
        }

        res.status(200).json({ message: 'Password reset successful' });
    } catch (error) {
        log.error('Password reset error', { error: error.message });
        res.status(500).json({ message: 'Server error' });
    }
});

// Change password (authenticated)
router.post('/password/change', auth, requireStrings('currentPassword', 'newPassword'), async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;

        if (!currentPassword || !newPassword) {
            return res.status(400).json({ message: 'Current password and new password are required' });
        }

        const validPassword = isValidPassword(newPassword);
        if (validPassword !== true) {
            return res.status(400).json({ message: validPassword });
        }

        const user = await User.findOne({ email: req.user.email });
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        if (isDemo(user.email)) {
            return res.status(400).json({ message: 'Password change is not allowed for demo account' });
        }

        const isMatch = await bcrypt.compare(currentPassword, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: 'Current password is incorrect' });
        }

        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(newPassword, salt);
        user.accountSetupPending = false;
        user.resetPasswordToken = undefined;
        user.resetPasswordExpires = undefined;
        // Every other session ends here; the current one continues with a new token.
        revokeAllSessions(user);
        const { token } = await issueLoginSession(res, user);

        log.info('Password changed successfully', { email: user.email });

        try {
            await sendPasswordChangeConfirmation(user.username, user.email);
        } catch (emailError) {
            log.error('Failed to send confirmation email', { error: emailError.message });
        }

        res.status(200).json({ message: 'Password changed successfully', token });
    } catch (error) {
        log.error('Password change error', { error: error.message });
        res.status(500).json({ message: 'Server error' });
    }
});

module.exports = router;
