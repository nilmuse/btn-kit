import { attachButton } from 'btn-kit';
import { attachRipple } from 'btn-kit/ripple';
import { Btn } from 'btn-kit/vue';
import { createApp, createSSRApp, h, nextTick, ref, withModifiers } from 'vue';
import { createMemoryHistory, createRouter, RouterLink } from 'vue-router';

export const ssrView = () =>
  h('div', [
    h(
      Btn,
      { id: 'ssr-disabled', href: '/one', disabled: true, 'aria-label': 'Next' },
      { icon: () => '→' },
    ),
    h(
      Btn,
      { id: 'ssr-busy', progress: true, type: 'submit', name: 'save', value: 'yes' },
      () => 'Save',
    ),
    h(Btn, { id: 'ssr-link', href: '/two', progress: true, tabindex: 3 }, () => 'Two'),
  ]);

if (typeof window !== 'undefined') {
  window.lib = { attachButton, attachRipple, Btn, h, createApp, nextTick, ref };
  window.runContracts = async () => {
    const checks = [];
    const check = (condition, name) => {
      checks.push({ name, pass: !!condition });
      if (!condition) throw new Error(name);
    };
    const throws = (fn, name) => {
      let error;
      try {
        fn();
      } catch (caught) {
        error = caught;
      }
      check(error instanceof TypeError, name);
    };
    const host = document.querySelector('main');
    const make = (tag = 'button', attrs = '') => {
      host.insertAdjacentHTML(
        'beforeend',
        `<${tag} class="bk" ${tag === 'button' ? 'type="button"' : ''} ${attrs}><span class="bk__content">Save</span></${tag}>`,
      );
      return host.lastElementChild;
    };
    const click = (el, type = 'click', options = {}) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...options });
      el.dispatchEvent(event);
      return event;
    };
    const button = make();
    throws(() => attachButton(document.createElement('div')), 'reject non-native root');
    throws(() => attachButton(button, { href: '/bad' }), 'reject button href before attach');
    const controller = attachButton(button);
    throws(() => attachButton(button), 'reject second Behavior owner');
    let actions = 0;
    button.addEventListener('click', () => {
      actions++;
      controller.update({ progress: true });
    });
    check(!click(button).defaultPrevented && actions === 1, 'first click admitted');
    check(click(button).defaultPrevented && actions === 1, 'repeat click blocked synchronously');
    check(click(button, 'auxclick').defaultPrevented, 'auxclick blocked');
    check(
      !button.disabled && button.getAttribute('aria-busy') === 'true',
      'Progress keeps native enabled',
    );
    button.click();
    check(actions === 1, 'programmatic click blocked');
    controller.update({ disabled: true, progress: undefined });
    check(
      button.disabled && button.getAttribute('aria-busy') === 'true',
      'patch undefined preserves Progress',
    );
    controller.update({ disabled: false, progress: false });
    button.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    check(button.hasAttribute('data-bk-pressed'), 'button Space static feedback');
    button.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
    check(!button.hasAttribute('data-bk-pressed'), 'keyup feedback cleanup');
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    controller.update({ progress: true });
    check(!button.hasAttribute('data-bk-pressed'), 'unavailable clears keyboard feedback');
    controller.update({ progress: false });
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    button.dispatchEvent(new FocusEvent('blur'));
    check(!button.hasAttribute('data-bk-pressed'), 'blur feedback cleanup');
    button.setAttribute('aria-disabled', 'true');
    check(click(button).defaultPrevented, 'current external ARIA guarded');
    button.setAttribute('aria-disabled', 'application');
    button.style.setProperty('--application', 'keep');
    controller.dispose();
    controller.dispose();
    controller.update({ disabled: true });
    check(
      button.getAttribute('aria-disabled') === 'application' &&
        button.style.getPropertyValue('--application') === 'keep',
      'dispose preserves application writes',
    );
    check(!click(button).defaultPrevented, 'dispose removes admission guard');
    attachButton(button).dispose();
    check(!button.hasAttribute('data-bk-pressed'), 'repeated attach/dispose leaves no feedback');

    const link = make('a', 'href="/old" target="_blank" rel="noopener"');
    const linkController = attachButton(link, { progress: true });
    check(
      !link.hasAttribute('href') && link.getAttribute('role') === 'link' && link.tabIndex === 0,
      'Progress link semantics and focusability',
    );
    linkController.update({ href: '/latest', disabled: true });
    check(link.tabIndex === -1 && !link.hasAttribute('href'), 'Disabled wins over Progress');
    linkController.update({ progress: false, disabled: false });
    check(
      link.getAttribute('href') === '/latest' &&
        !link.hasAttribute('role') &&
        link.target === '_blank',
      'unblock restores latest literal href and attrs',
    );
    link.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    check(!link.hasAttribute('data-bk-pressed'), 'anchor Space is not button feedback');
    link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    check(link.hasAttribute('data-bk-pressed'), 'anchor Enter static feedback');
    linkController.update({ progress: true, href: null });
    linkController.dispose();
    check(
      !link.hasAttribute('href') && !link.hasAttribute('data-bk-pressed'),
      'dispose restores latest null destination',
    );

    const form = document.createElement('form');
    form.innerHTML =
      '<input name="required" required><button class="bk" type="submit" name="action" value="save"><span class="bk__content">Send</span></button><fieldset disabled><legend><button type="button">Legend</button></legend><button type="button">Child</button></fieldset>';
    host.append(form);
    const submitter = form.querySelector('button');
    const submitController = attachButton(submitter);
    let submits = 0;
    let nativeData;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submits++;
      nativeData = [
        event.submitter === submitter,
        new FormData(form, event.submitter).get('action'),
      ];
      submitController.update({ progress: true });
    });
    submitter.click();
    check(submits === 0, 'native validation retained');
    form.querySelector('input').value = 'ok';
    const markBusy = () => submitController.update({ progress: true });
    submitter.addEventListener('click', markBusy);
    submitter.click();
    submitter.click();
    check(
      submits === 1 && nativeData[0] && nativeData[1] === 'save',
      'first submit survives click-time Progress; native submitter/name/value retained',
    );
    submitter.removeEventListener('click', markBusy);
    const [legend, child] = form.querySelectorAll('fieldset button');
    const a = attachButton(legend);
    const b = attachButton(child);
    check(
      !click(legend).defaultPrevented && click(child).defaultPrevented,
      'fieldset disabled and first legend exception',
    );
    form.querySelector('fieldset').disabled = false;
    b.update();
    check(
      !click(child).defaultPrevented && !child.hasAttribute('disabled'),
      'owner sync inherited availability without explicit Disabled',
    );
    a.dispose();
    b.dispose();
    submitController.dispose();

    const effectButton = make();
    const counts = { attach: 0, update: 0, dispose: 0 };
    const factory = () => {
      counts.attach++;
      return {
        update() {
          counts.update++;
        },
        dispose() {
          counts.dispose++;
        },
      };
    };
    const owner = attachButton(effectButton, { ripple: factory });
    owner.update({ progress: true });
    owner.update({ progress: false });
    check(
      counts.attach === 1 && counts.update === 2,
      'same factory identity updates without replacement',
    );
    throws(
      () =>
        owner.update({
          ripple: () => {
            throw new TypeError('factory failed');
          },
        }),
      'factory error propagated',
    );
    check(
      counts.dispose === 1 && !click(effectButton).defaultPrevented,
      'failed replacement leaves semantics working and effect off',
    );
    owner.update();
    check(counts.attach === 1, 'failed factory stays off on an equal update');
    owner.update({ ripple: factory });
    owner.update({ ripple: false });
    owner.dispose();
    check(counts.attach === 2 && counts.dispose === 2, 'off disposes effect once');
    throws(
      () =>
        attachButton(effectButton, {
          ripple: () => {
            throw new TypeError('attach failed');
          },
        }),
      'initial factory failure propagated',
    );
    attachButton(effectButton).dispose();
    check(
      !effectButton.hasAttribute('aria-disabled'),
      'failed initial attach rolls back fields and ownership',
    );

    const observed = { pointer: 0, media: 0, rect: 0, animation: 0 };
    const add = EventTarget.prototype.addEventListener;
    const media = window.matchMedia;
    const rect = Element.prototype.getBoundingClientRect;
    const animate = Element.prototype.animate;
    EventTarget.prototype.addEventListener = function (type, ...rest) {
      if (type.startsWith('pointer')) observed.pointer++;
      return add.call(this, type, ...rest);
    };
    window.matchMedia = (...args) => {
      observed.media++;
      return media(...args);
    };
    Element.prototype.getBoundingClientRect = function () {
      observed.rect++;
      return rect.call(this);
    };
    Element.prototype.animate = function (...args) {
      observed.animation++;
      return animate.apply(this, args);
    };
    try {
      const off = attachButton(make());
      off.update({ progress: true });
      off.dispose();
      const offHost = document.createElement('div');
      host.append(offHost);
      const offVue = createApp({ render: () => h(Btn, null, () => 'No ripple') });
      offVue.mount(offHost);
      offVue.unmount();
    } finally {
      EventTarget.prototype.addEventListener = add;
      window.matchMedia = media;
      Element.prototype.getBoundingClientRect = rect;
      Element.prototype.animate = animate;
    }
    check(
      Object.values(observed).every((count) => count === 0),
      'Ripple off: no pointer listeners/media/measurements/animations',
    );

    const vueHost = document.createElement('div');
    host.append(vueHost);
    const pending = ref(false),
      disabled = ref(false),
      href = ref('/initial'),
      effect = ref(false);
    const exposed = ref();
    const log = [];
    let reenter = false;
    const app = createApp({
      render: () =>
        h(
          Btn,
          {
            ref: exposed,
            href: href.value,
            disabled: disabled.value,
            progress: pending.value,
            ripple: effect.value,
            class: ['application', { active: true }],
            style: [{ color: 'rgb(30, 40, 50)' }, { '--bk-height': '60px' }],
            id: 'vue-button',
            title: 'Title',
            'data-custom': 'yes',
            'aria-label': 'Save',
            target: '_blank',
            onClickCapture: () => log.push('capture'),
            onClickCaptureOnce: () => log.push('capture-once'),
            onClickOnce: () => log.push('once'),
            onClick: (event) => {
              log.push(event);
              if (reenter) {
                reenter = false;
                pending.value = true;
                event.currentTarget.click();
              }
            },
            onAuxclick: (event) => log.push(event),
            onFocus: (event) => log.push(event),
          },
          { default: () => 'Save', leading: () => '+', trailing: () => '→' },
        ),
    });
    app.mount(vueHost);
    let el = exposed.value.el;
    check(el === vueHost.firstElementChild && el.tagName === 'A', 'Vue ref exposes native root');
    check(
      el.classList.contains('application') &&
        el.classList.contains('active') &&
        el.style.getPropertyValue('--bk-height') === '60px' &&
        el.dataset.custom === 'yes',
      'Vue class/style/attrs merging',
    );
    check(
      el.querySelectorAll('.bk__icon[aria-hidden="true"]').length === 2 &&
        !!el.querySelector('.bk__label'),
      'Vue content slots use library wrappers',
    );
    disabled.value = true;
    await nextTick();
    click(el);
    click(el, 'auxclick');
    check(
      log.length === 0 && !el.hasAttribute('href') && el.tabIndex === -1,
      'Vue blocked capture/once/bubble/aux callbacks all suppressed',
    );
    href.value = '/latest';
    pending.value = true;
    disabled.value = false;
    await nextTick();
    check(
      el.tabIndex === 0 && !el.hasAttribute('href') && el.getAttribute('aria-busy') === 'true',
      'Vue Progress preserves anchor root/focusability during href changes',
    );
    pending.value = false;
    await nextTick();
    const admitted = click(el);
    check(
      log[0] === 'capture' &&
        log[1] === 'capture-once' &&
        log.filter((item) => item === 'once').length === 1 &&
        log.includes(admitted),
      'Vue native event identity/order and once retained after blocked click',
    );
    log.length = 0;
    reenter = true;
    click(el);
    check(
      log.filter((item) => item instanceof MouseEvent).length === 2,
      'nested click before parent reactive flush remains admitted',
    );
    await nextTick();
    log.length = 0;
    click(el);
    check(log.length === 0, 'nested/repeated click after reactive flush is blocked');
    pending.value = false;
    await nextTick();
    effect.value = factory;
    await nextTick();
    const beforeFactoryReplace = counts.dispose;
    effect.value = () => factory();
    await nextTick();
    check(
      counts.dispose === beforeFactoryReplace + 1,
      'Vue factory replacement disposes previous handle',
    );
    const beforeReplace = counts.dispose;
    href.value = undefined;
    await nextTick();
    el = exposed.value.el;
    check(
      el.tagName === 'BUTTON' && el.type === 'button' && counts.dispose === beforeReplace + 1,
      'Vue root replacement disposes old effect before attaching new root',
    );
    effect.value = false;
    await nextTick();
    check(counts.attach === counts.dispose, 'Vue factory off releases all handles');
    app.unmount();
    check(
      !exposed.value && !el.hasAttribute('data-bk-pressed'),
      'Vue unmount cleans exposed ref and feedback',
    );

    let prevented;
    const modifierApp = createApp({
      render: () =>
        h(
          Btn,
          {
            onClick: withModifiers(
              (event) => {
                prevented = event.defaultPrevented;
              },
              ['prevent'],
            ),
            onKeydown: (event) => {
              check(event instanceof KeyboardEvent, 'native keyboard event forwarded');
            },
          },
          () => 'Prevent',
        ),
    });
    modifierApp.mount(vueHost);
    click(vueHost.firstElementChild);
    vueHost.firstElementChild.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    check(prevented, 'Vue event modifiers preserve preventDefault');
    modifierApp.unmount();

    const arrayCalls = [];
    const arraysApp = createApp({
      render: () =>
        h(
          Btn,
          {
            onClick: [
              (event) => {
                arrayCalls.push(event);
                event.stopImmediatePropagation();
              },
              () => arrayCalls.push('unreachable'),
            ],
          },
          () => 'Array',
        ),
    });
    arraysApp.mount(vueHost);
    const immediateEvent = click(vueHost.firstElementChild);
    check(
      arrayCalls.length === 1 && arrayCalls[0] === immediateEvent,
      'immediate click after mount and callback arrays preserve native stopImmediatePropagation',
    );
    arraysApp.unmount();

    const vuePending = ref(false);
    let vueSubmits = 0;
    const formApp = createApp({
      render: () =>
        h(
          'form',
          {
            onSubmit: (event) => {
              event.preventDefault();
              vueSubmits++;
              vuePending.value = true;
            },
          },
          [
            h('input', { required: true, name: 'value' }),
            h(
              Btn,
              { type: 'submit', name: 'action', value: 'save', progress: vuePending.value },
              () => 'Submit',
            ),
          ],
        ),
    });
    formApp.mount(vueHost);
    const vueSubmit = vueHost.querySelector('button');
    vueSubmit.click();
    check(vueSubmits === 0, 'Vue form retains native validation');
    vueHost.querySelector('input').value = 'valid';
    vueSubmit.click();
    await nextTick();
    vueSubmit.click();
    check(
      vueSubmits === 1 && !vueSubmit.disabled && vueSubmit.getAttribute('aria-busy') === 'true',
      'Vue first submit admitted and repeat blocked after props flush',
    );
    formApp.unmount();

    const ssrHost = document.querySelector('#ssr');
    const markup = ssrHost.innerHTML;
    const ssrApp = createSSRApp({ render: ssrView });
    ssrApp.mount(ssrHost);
    check(ssrHost.innerHTML === markup, 'SSR hydration needs no semantic DOM repair');
    ssrApp.unmount();

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { render: () => null } },
        { path: '/one', component: { render: () => null } },
        { path: '/two', component: { render: () => null } },
      ],
    });
    await router.push('/');
    await router.isReady();
    const locked = ref(false),
      to = ref('/one');
    let navigations = 0;
    router.afterEach(() => navigations++);
    const routerApp = createApp({
      render: () =>
        h(
          RouterLink,
          { to: to.value, custom: true },
          {
            default: ({ href, navigate }) =>
              h(Btn, { href, disabled: locked.value, onClick: navigate }, () => 'Route'),
          },
        ),
    });
    routerApp.use(router);
    routerApp.mount(vueHost);
    const routeEl = vueHost.firstElementChild;
    const nativeDefaults = [];
    routeEl.addEventListener('click', (event) => {
      nativeDefaults.push(event.defaultPrevented);
      event.preventDefault();
    });
    routeEl.addEventListener('auxclick', (event) => event.preventDefault());
    click(routeEl);
    await new Promise((resolve) => setTimeout(resolve, 0));
    check(
      router.currentRoute.value.path === '/one' && navigations === 1,
      'RouterLink native click navigates once',
    );
    locked.value = true;
    to.value = '/two';
    await nextTick();
    check(
      !routeEl.hasAttribute('href') && click(routeEl).defaultPrevented,
      'Router blocked while destination changes',
    );
    locked.value = false;
    await nextTick();
    check(routeEl.getAttribute('href') === '/two', 'Router latest href restored');
    for (const options of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }])
      click(routeEl, 'click', options);
    click(routeEl, 'auxclick', { button: 1 });
    routeEl.target = '_blank';
    click(routeEl);
    routeEl.removeAttribute('target');
    await new Promise((resolve) => setTimeout(resolve, 0));
    check(
      navigations === 1 && nativeDefaults.slice(-5).every((prevented) => !prevented),
      'Router/native modifier, middle and blank clicks are not intercepted',
    );
    click(routeEl);
    await new Promise((resolve) => setTimeout(resolve, 0));
    check(
      router.currentRoute.value.path === '/two' && navigations === 2,
      'Router unblock navigates once to latest destination',
    );
    routerApp.unmount();

    const touchListeners = new Map();
    const nativeAdd = EventTarget.prototype.addEventListener;
    const nativeRemove = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      if (type === 'touchstart' && options?.passive === true) {
        check(!options.capture, 'touch workaround uses bubble phase');
        const listeners = touchListeners.get(this) ?? new Set();
        listeners.add(listener);
        touchListeners.set(this, listeners);
      }
      return nativeAdd.call(this, type, listener, options);
    };
    EventTarget.prototype.removeEventListener = function (type, listener, options) {
      if (type === 'touchstart' && !(typeof options === 'boolean' ? options : options?.capture))
        touchListeners.get(this)?.delete(listener);
      return nativeRemove.call(this, type, listener, options);
    };
    const touchCount = (element) => touchListeners.get(element)?.size ?? 0;
    try {
      const sample = make();
      let touches = 0;
      const appTouch = () => {
        touches++;
      };
      sample.ontouchstart = appTouch;
      sample.addEventListener('touchstart', appTouch);
      for (let cycle = 0; cycle < 3; cycle++) {
        const owner = attachButton(sample);
        for (let update = 0; update < 3; update++) owner.update();
        check(touchCount(sample) === 1, 'Behavior owns one passive touch listener across updates');
        const event = new Event('touchstart', { cancelable: true });
        sample.dispatchEvent(event);
        check(
          !event.defaultPrevented && !sample.hasAttribute('data-bk-pressed'),
          'touch workaround leaves native activation and Pressed to the browser',
        );
        owner.dispose();
        owner.dispose();
        check(touchCount(sample) === 0, 'Behavior repeated disposal removes its touch listener');
      }
      check(
        touches >= 3 && sample.ontouchstart === appTouch,
        'application touch listeners and handler property survive',
      );
      throws(
        () =>
          attachButton(sample, {
            ripple: () => {
              throw new TypeError('attach failed');
            },
          }),
        'failed attach propagates factory error',
      );
      check(touchCount(sample) === 0, 'failed attach cleans up touch listener');
      const throwing = attachButton(sample, {
        ripple: () => ({
          update() {},
          dispose() {
            throw new Error('dispose failed');
          },
        }),
      });
      try {
        throwing.dispose();
      } catch {
        /* The owning finally must still release listeners. */
      }
      check(touchCount(sample) === 0, 'throwing effect cleanup still releases touch listener');
      attachButton(sample).dispose();
      check(touchCount(sample) === 0, 'failed cleanup does not retain Behavior ownership');

      const touchHost = document.createElement('div');
      host.append(touchHost);
      for (let cycle = 0; cycle < 2; cycle++) {
        const asLink = ref(false),
          revision = ref(0);
        const touchApp = createApp({
          render: () =>
            h(
              Btn,
              {
                href: asLink.value ? '#touch' : undefined,
                'data-revision': revision.value,
                onTouchstart: appTouch,
              },
              () => 'Touch',
            ),
        });
        touchApp.mount(touchHost);
        let current = touchHost.firstElementChild;
        check(touchCount(current) === 1, 'Vue mount reuses one passive touch listener');
        for (let update = 0; update < 3; update++) {
          revision.value++;
          await nextTick();
        }
        check(touchCount(current) === 1, 'Vue updates do not accumulate passive listeners');
        const before = touches;
        current.dispatchEvent(new Event('touchstart'));
        check(touches === before + 1, 'Vue application touch callback is preserved');
        for (const link of [true, false]) {
          const previous = current;
          asLink.value = link;
          await nextTick();
          current = touchHost.firstElementChild;
          check(
            touchCount(previous) === 0 && touchCount(current) === 1,
            'Vue root replacement transfers touch listener without accumulation',
          );
        }
        touchApp.unmount();
        check(touchCount(current) === 0, 'Vue unmount cleans up passive touch listener');
      }
      check(
        [...touchListeners.values()].every((listeners) => listeners.size === 0),
        'all owned touch listeners released',
      );
    } finally {
      EventTarget.prototype.addEventListener = nativeAdd;
      EventTarget.prototype.removeEventListener = nativeRemove;
    }
    return checks;
  };
}
