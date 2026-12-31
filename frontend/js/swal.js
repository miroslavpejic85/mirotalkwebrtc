'use strict';

Swal = Swal.mixin({
    buttonsStyling: false,
    reverseButtons: true,
    confirmButtonText: t('common.ok'),
    cancelButtonText: t('common.cancel'),
});

let activeToast = null;

const popupTitles = {
    info: t('common.info'),
    success: t('common.success'),
    warning: t('common.warning'),
    error: t('common.error'),
};

function popupMessage(type, message, timer = 3000) {
    switch (type) {
        case 'info':
        case 'success':
        case 'warning':
        case 'error':
            Swal.fire({
                allowOutsideClick: false,
                allowEscapeKey: false,
                position: 'top',
                icon: type,
                title: popupTitles[type],
                html: message,
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            });
            break;
        case 'copyRoom':
            Swal.fire({
                allowOutsideClick: false,
                allowEscapeKey: false,
                position: 'top',
                title: t('common.copyRoom'),
                html: message,
                confirmButtonText: t('common.copyRoomUrl'),
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            });
            break;
        case 'toast':
            if (activeToast) activeToast.close();
            const Toast = Swal.mixin({
                toast: true,
                position: 'top-end',
                icon: 'info',
                showConfirmButton: false,
                timer: timer,
                timerProgressBar: true,
            });
            activeToast = Toast.fire({
                icon: 'info',
                text: message,
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            });
            activeToast.then(() => {
                activeToast = null;
            });
            break;
        default:
            alert(message);
    }
}
