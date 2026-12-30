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

  // Step 5: Drag-and-drop photo preview, live crop framing & file size feedback
  var maxBytes = 5 * 1024 * 1024;
  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  var photoInput = document.getElementById('photo');
  var cropImg = document.getElementById('photoPreviewImg');
  var cropEmpty = document.getElementById('photoPreviewEmpty');
  var cropX = document.getElementById('crop_x');
  var cropY = document.getElementById('crop_y');
  var cropZoom = document.getElementById('crop_zoom');

  function updateCropPreview() {
    if (!cropImg) return;
    var x = cropX ? Math.min(100, Math.max(0, Number(cropX.value) || 50)) : 50;
    var y = cropY ? Math.min(100, Math.max(0, Number(cropY.value) || 50)) : 50;
    var z = cropZoom ? Math.min(3, Math.max(1, Number(cropZoom.value) || 1)) : 1;
    cropImg.style.setProperty('--crop-x', x + '%');
    cropImg.style.setProperty('--crop-y', y + '%');
    cropImg.style.setProperty('--crop-zoom', String(z));
  }

  [cropX, cropY, cropZoom].forEach(function (el) {
    if (el) el.addEventListener('input', updateCropPreview);
  });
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

  // Prevent double submit visually on wizard form
  var wizardForm = document.getElementById('gsWizardForm');
  if (wizardForm) {
    wizardForm.addEventListener('submit', function () {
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
  }
})();
