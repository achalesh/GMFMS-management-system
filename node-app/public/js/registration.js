(function () {
  // Step 1: Cascading District -> Block -> Grama Panchayat selector
  var district = document.getElementById('district');
  var block = document.getElementById('block');
  var panchayat = document.getElementById('panchayat');

  if (district && block && panchayat) {
    var blocks = Array.prototype.slice.call(block.options).map(function (o) { return o.cloneNode(true); });
    var panchayats = Array.prototype.slice.call(panchayat.options).map(function (o) { return o.cloneNode(true); });
    var blockCount = document.getElementById('blockCount');
    var panchayatCount = document.getElementById('panchayatCount');

    function updatePanchayats() {
      var value = panchayat.value;
      var filtered = panchayats.filter(function (o) {
        return !o.value || o.dataset.block === block.value;
      });
      panchayat.replaceChildren.apply(panchayat, filtered.map(function (o) { return o.cloneNode(true); }));
      panchayat.value = Array.prototype.some.call(panchayat.options, function (o) { return o.value === value; }) ? value : '';
      if (panchayatCount) {
        var count = Math.max(0, filtered.length - 1);
        panchayatCount.textContent = block.value ? count + ' panchayat' + (count === 1 ? '' : 's') + ' available' : 'Select a block first';
      }
    }

    function updateBlocks() {
      var value = block.value;
      var filtered = blocks.filter(function (o) {
        return !o.value || o.dataset.district === district.value;
      });
      block.replaceChildren.apply(block, filtered.map(function (o) { return o.cloneNode(true); }));
      block.value = Array.prototype.some.call(block.options, function (o) { return o.value === value; }) ? value : '';
      if (blockCount) {
        var count = Math.max(0, filtered.length - 1);
        blockCount.textContent = district.value ? count + ' block' + (count === 1 ? '' : 's') + ' available' : 'Select a district first';
      }
      updatePanchayats();
    }

    district.addEventListener('change', updateBlocks);
    block.addEventListener('change', updatePanchayats);
    updateBlocks();
  }

  // Step 5: Drag-and-drop uploads, live portrait crop sliders & drag-to-pan
  var maxBytes = 5 * 1024 * 1024;
  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  var photoInput = document.getElementById('photo');
  var cropImg = document.getElementById('photoPreviewImg');
  var cropEmpty = document.getElementById('photoPreviewEmpty');
  var cropFrame = document.getElementById('photoCropFrame');
  var cropX = document.getElementById('crop_x');
  var cropY = document.getElementById('crop_y');
  var cropZoom = document.getElementById('crop_zoom');
  var resetCropBtn = document.getElementById('resetCropBtn');

  function updateCropPreview() {
    var x = cropX ? Math.min(100, Math.max(0, Number(cropX.value) || 0)) : 50;
    var y = cropY ? Math.min(100, Math.max(0, Number(cropY.value) || 0)) : 50;
    var z = cropZoom ? Math.min(3, Math.max(1, Number(cropZoom.value) || 1)) : 1;
    var outX = document.getElementById('out-crop_x');
    var outY = document.getElementById('out-crop_y');
    var outZ = document.getElementById('out-crop_zoom');
    if (outX) outX.textContent = Math.round(x) + '%';
    if (outY) outY.textContent = Math.round(y) + '%';
    if (outZ) outZ.textContent = z.toFixed(1) + '×';
    if (cropImg) {
      cropImg.style.setProperty('--crop-x', x + '%');
      cropImg.style.setProperty('--crop-y', y + '%');
      cropImg.style.setProperty('--crop-zoom', String(z));
    }
  }

  [cropX, cropY, cropZoom].forEach(function (el) {
    if (el) el.addEventListener('input', updateCropPreview);
  });

  if (resetCropBtn && cropX && cropY && cropZoom) {
    resetCropBtn.addEventListener('click', function () {
      cropX.value = '50';
      cropY.value = '50';
      cropZoom.value = '1';
      updateCropPreview();
    });
  }

  // Drag-to-pan inside the 3:4 portrait frame
  if (cropFrame && cropX && cropY) {
    var dragging = false;
    var startX = 0;
    var startY = 0;
    var baseX = 50;
    var baseY = 50;

    cropFrame.addEventListener('pointerdown', function (e) {
      if (!cropImg || cropImg.hidden) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      baseX = Number(cropX.value) || 50;
      baseY = Number(cropY.value) || 50;
      cropFrame.classList.add('is-dragging');
      if (cropFrame.setPointerCapture) cropFrame.setPointerCapture(e.pointerId);
    });

    cropFrame.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var rect = cropFrame.getBoundingClientRect();
      var dx = ((startX - e.clientX) / Math.max(1, rect.width)) * 100;
      var dy = ((startY - e.clientY) / Math.max(1, rect.height)) * 100;
      cropX.value = String(Math.round(Math.min(100, Math.max(0, baseX + dx))));
      cropY.value = String(Math.round(Math.min(100, Math.max(0, baseY + dy))));
      updateCropPreview();
    });

    ['pointerup', 'pointercancel'].forEach(function (ev) {
      cropFrame.addEventListener(ev, function () {
        dragging = false;
        cropFrame.classList.remove('is-dragging');
      });
    });
  }
  updateCropPreview();

  document.querySelectorAll('.gs-dropzone').forEach(function (zone) {
    var input = zone.querySelector('input[type="file"]');
    if (!input) return;

    ['dragenter', 'dragover'].forEach(function (ev) {
      zone.addEventListener(ev, function (e) {
        e.preventDefault();
        zone.classList.add('is-dragover');
      });
    });

    ['dragleave', 'drop'].forEach(function (ev) {
      zone.addEventListener(ev, function (e) {
        e.preventDefault();
        zone.classList.remove('is-dragover');
      });
    });

    zone.addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        try {
          input.files = e.dataTransfer.files;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        } catch (err) {}
      }
    });
  });

  document.querySelectorAll('.gs-wizard-body input[type="file"]').forEach(function (input) {
    input.addEventListener('change', function () {
      var feedback = document.getElementById('feedback-' + input.id);
      var file = input.files && input.files[0];
      if (!feedback) return;
      if (!file) {
        feedback.textContent = '';
        feedback.classList.remove('is-error');
        return;
      }
      if (file.size > maxBytes) {
        feedback.textContent = file.name + ' (' + formatBytes(file.size) + ') exceeds the 5 MB limit.';
        feedback.classList.add('is-error');
      } else {
        feedback.textContent = 'Selected: ' + file.name + ' (' + formatBytes(file.size) + ')';
        feedback.classList.remove('is-error');
      }

      if (input === photoInput && file.type && file.type.indexOf('image/') === 0 && cropImg) {
        var url = URL.createObjectURL(file);
        cropImg.src = url;
        cropImg.hidden = false;
        if (cropEmpty) cropEmpty.hidden = true;
        updateCropPreview();
      }
    });
  });

  // Inline client-side field validation + accessible focus on errors
  var wizardForm = document.getElementById('gsWizardForm');
  function showFieldError(field, message) {
    var msgId = 'err-' + (field.id || field.name);
    var msgEl = document.getElementById(msgId);
    if (!message) {
      field.removeAttribute('aria-invalid');
      field.classList.remove('gs-input-invalid');
      if (msgEl) msgEl.remove();
      return;
    }
    field.setAttribute('aria-invalid', 'true');
    field.classList.add('gs-input-invalid');
    if (!msgEl) {
      msgEl = document.createElement('p');
      msgEl.id = msgId;
      msgEl.className = 'gs-field-error';
      msgEl.setAttribute('role', 'alert');
      var container = field.closest('.gs-field-group') || field.parentElement;
      if (container) container.appendChild(msgEl);
    }
    msgEl.textContent = message;
  }

  function friendlyMessage(field) {
    if (field.validity.valueMissing) return 'This field is required.';
    if (field.validity.typeMismatch && field.type === 'email') return 'Please enter a valid email address.';
    if (field.validity.rangeUnderflow) return 'Value must be at least ' + field.min + '.';
    if (field.validity.rangeOverflow) return 'Value must be at most ' + field.max + '.';
    if (field.validity.tooLong) return 'Maximum length is ' + field.maxLength + ' characters.';
    return field.validationMessage || 'Please check this field.';
  }

  if (wizardForm) {
    var inputs = wizardForm.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]), select, textarea');
    var firstInvalid = null;

    inputs.forEach(function (field) {
      field.addEventListener('blur', function () {
        if (!field.checkValidity()) {
          showFieldError(field, friendlyMessage(field));
        } else {
          showFieldError(field, '');
        }
      });
      field.addEventListener('input', function () {
        if (field.classList.contains('gs-input-invalid') && field.checkValidity()) {
          showFieldError(field, '');
        }
      });
      field.addEventListener('change', function () {
        if (field.classList.contains('gs-input-invalid') && field.checkValidity()) {
          showFieldError(field, '');
        }
      });
      field.addEventListener('invalid', function () {
        showFieldError(field, friendlyMessage(field));
        if (!firstInvalid) {
          firstInvalid = field;
          window.setTimeout(function () {
            if (firstInvalid) {
              firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
              firstInvalid = null;
            }
          }, 10);
        }
      });
    });

    wizardForm.addEventListener('submit', function () {
      isDirty = false;
      var btn = wizardForm.querySelector('button[type="submit"]');
      if (btn && !btn.dataset.submitting) {
        btn.dataset.submitting = '1';
        btn.dataset.originalLabel = btn.textContent;
        btn.textContent = 'Saving…';
        btn.setAttribute('aria-busy', 'true');
        window.setTimeout(function () {
          btn.dataset.submitting = '';
          btn.textContent = btn.dataset.originalLabel || 'Continue';
          btn.removeAttribute('aria-busy');
        }, 6000);
      }
    });

    // Warn before leaving if the applicant edited fields without saving
    var isDirty = false;
    wizardForm.addEventListener('input', function () { isDirty = true; });
    wizardForm.addEventListener('change', function () { isDirty = true; });
    window.addEventListener('beforeunload', function (e) {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = '';
    });
  }

  // Scroll server-side error alert into view on load
  var serverAlert = document.querySelector('.gs-wizard-body .gs-alert-error');
  if (serverAlert) {
    serverAlert.setAttribute('tabindex', '-1');
    serverAlert.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
})();
